const { createCipheriv, createDecipheriv, createHmac, randomBytes } = require("crypto");
const { QueryTypes } = require("sequelize");
const { normalizarEmail } = require("../validacoes/autenticacao");
const { criarModeloEmail, TIPOS_EMAIL, EMAILS_POS_VENDA } = require("./modelos-email");

const INTERVALOS_MS = [60000, 300000, 1800000];
const MAX_ESPERA_MS = 7 * 24 * 3600000;
const TAMANHO_LOTE = 10;
const FALHAS_CONHECIDAS = /^(http-[45][0-9]{2}|timeout|conexao-indisponivel|falha-de-rede|resposta-inesperada|destinatario-nao-autorizado)$/;

function chaveDaFila(ambiente, transporte) {
  if (ambiente.emails?.modo === "sendgrid") return Buffer.from(ambiente.emails.chaveFila, "hex");
  if (ambiente.nome === "teste" && transporte?.enviar) {
    return createHmac("sha256", ambiente.segredo).update("fila-emails-de-teste").digest();
  }
  return null;
}

function cifrar(chave, evento, tipo, dados) {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave, iv);
  cifra.setAAD(Buffer.from(tipo + ":" + evento));
  const conteudo = Buffer.concat([cifra.update(JSON.stringify(dados), "utf8"), cifra.final()]);
  return Buffer.concat([iv, cifra.getAuthTag(), conteudo]);
}

function decifrar(chave, registro) {
  const { tipo, conteudo } = registro;
  const cifra = createDecipheriv("aes-256-gcm", chave, conteudo.subarray(0, 12));
  cifra.setAAD(Buffer.from(tipo + ":" + registro.chave));
  cifra.setAuthTag(conteudo.subarray(12, 28));
  return JSON.parse(Buffer.concat([cifra.update(conteudo.subarray(28)), cifra.final()]).toString("utf8"));
}

function criarServicoEmails(banco, ambiente, transporte) {
  const chaveFila = chaveDaFila(ambiente, transporte);

  function registrar(tipo, chave, dados, transaction, expiraEm = null) {
    if (!chaveFila || !dados.destinatario) return;
    const conteudo = cifrar(chaveFila, chave, tipo, dados);
    return banco.query(`
      INSERT INTO fila_emails (tipo, chave, conteudo, expira_em)
      VALUES ($tipo, $chave, $conteudo, COALESCE($expiraEm::timestamptz, statement_timestamp() + interval '7 days'))
      ON CONFLICT (chave) DO NOTHING
    `, { bind: { tipo, chave, conteudo, expiraEm }, transaction });
  }

  return {
    conta(tipo, usuario, transaction, { token, codigo, versao } = {}) {
      const chave = [tipo, usuario.id, token?.id ?? versao].filter((parte) => parte != null).join(":");
      return registrar(tipo, chave, {
        usuarioId: usuario.id, tokenId: token?.id, codigo, nome: usuario.nome,
        destinatario: normalizarEmail(usuario.email),
      }, transaction, token?.expiraEm);
    },
    posVenda(solicitacao, pedido, usuario, situacao, transaction) {
      if (!Object.prototype.hasOwnProperty.call(EMAILS_POS_VENDA, situacao) ||
          !usuario?.ativo || !usuario.emailVerificadoEm ||
          String(pedido.usuarioId) !== String(usuario.id)) return;
      const tipo = EMAILS_POS_VENDA[situacao];
      return registrar(tipo, tipo + ":" + solicitacao.id, {
        solicitacaoId: String(solicitacao.id), numero: pedido.numero,
        usuarioId: usuario.id, nome: usuario.nome,
        destinatario: normalizarEmail(usuario.email), exigeEmailVerificado: true,
      }, transaction);
    },
    pedido(tipo, pedido, transaction, rastreamento) {
      return registrar(tipo, tipo + ":" + pedido.id, {
        id: String(pedido.id), numero: pedido.numero, totalCentavos: pedido.totalCentavos,
        nome: pedido.cliente?.nome, destinatario: normalizarEmail(pedido.cliente?.email), rastreamento,
      }, transaction);
    },
  };
}

function criarProcessadorEmails(banco, ambiente, transporte, log = console) {
  const chaveFila = chaveDaFila(ambiente, transporte);

  function registrarFalha({ id, tipo }, codigo) {
    log.error("Falha no processamento de e-mail MALF.", { id: String(id), tipo, codigo });
  }

  async function encerrarAbandonados() {
    const registros = await banco.query(`
      WITH lote AS (
        SELECT id FROM fila_emails
        WHERE estado = 'processando' AND reservado_ate <= statement_timestamp()
        ORDER BY reservado_ate LIMIT 100 FOR UPDATE SKIP LOCKED
      )
      UPDATE fila_emails SET estado = 'incerto', codigo_falha = 'processamento-interrompido',
        conteudo = NULL, reservado_ate = NULL, finalizado_em = statement_timestamp()
      FROM lote WHERE fila_emails.id = lote.id
      RETURNING fila_emails.id, tipo
    `, { type: QueryTypes.SELECT });
    for (const registro of registros) registrarFalha(registro, "processamento-interrompido");
  }

  async function reservar() {
    const [registro] = await banco.query(`
      WITH candidato AS (
        SELECT id FROM fila_emails
        WHERE estado = 'pendente' AND proxima_tentativa_em <= statement_timestamp()
        ORDER BY proxima_tentativa_em, id LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE fila_emails SET estado = 'processando', tentativas = tentativas + 1,
        reservado_ate = statement_timestamp() + interval '2 minutes'
      FROM candidato WHERE fila_emails.id = candidato.id
      RETURNING fila_emails.*, expira_em > statement_timestamp() AS vigente
    `, { type: QueryTypes.SELECT });
    return registro;
  }

  async function contaVigente(tipo, { usuarioId, tokenId, destinatario, exigeEmailVerificado }) {
    if (!usuarioId) return true;
    const [registro] = await banco.query(`
      SELECT 1 FROM usuarios u
      WHERE u.id = $usuarioId AND u.ativo AND u.email = $destinatario
        AND (NOT $exigeEmailVerificado::boolean OR u.email_verificado_em IS NOT NULL)
        AND ($tokenId::bigint IS NULL OR EXISTS (
          SELECT FROM tokens_usuarios t WHERE t.usuario_id = u.id AND t.id = $tokenId
            AND t.finalidade = $tipo AND t.usado_em IS NULL AND t.expira_em > statement_timestamp()
        ))
    `, { bind: { tipo, usuarioId, tokenId: tokenId ?? null, destinatario, exigeEmailVerificado: Boolean(exigeEmailVerificado) }, type: QueryTypes.SELECT });
    return Boolean(registro);
  }

  async function enviar(registro) {
    if (!registro.vigente) return { estado: "descartado" };
    let dados, mensagem;
    try {
      dados = decifrar(chaveFila, registro);
      mensagem = criarModeloEmail(ambiente.urlFrontend, registro.tipo, dados);
    } catch {
      return { estado: "falha", codigo: "conteudo-invalido" };
    }
    try {
      if (!await contaVigente(registro.tipo, dados)) return { estado: "descartado" };
    } catch {
      return { estado: "temporario", codigo: "consulta-indisponivel" };
    }
    try {
      const resultado = await transporte.enviar({ ...mensagem, id: String(registro.id) });
      const { estado, codigo, esperaMs } = resultado ?? {};
      if (estado === "aceito") return { estado };
      if (["temporario", "falha", "incerto"].includes(estado) && typeof codigo === "string" && FALHAS_CONHECIDAS.test(codigo)) {
        return { estado, codigo, esperaMs };
      }
      return { estado: "incerto", codigo: "resposta-inesperada" };
    } catch {
      return { estado: "incerto", codigo: "falha-transporte" };
    }
  }

  async function finalizar(registro, { estado, codigo = null, esperaMs }) {
    const { id, tentativas } = registro;
    const intervalo = INTERVALOS_MS[tentativas - 1];
    const repetir = estado === "temporario" && intervalo !== undefined;
    const espera = Number.isFinite(esperaMs) ? Math.min(esperaMs, MAX_ESPERA_MS) : 0;
    const proxima = repetir ? Math.max(intervalo, espera) : null;
    const destino = repetir ? "pendente" : estado === "temporario" ? "falha" : estado;

    await banco.query(`
      UPDATE fila_emails SET estado = $destino::varchar, codigo_falha = $codigo, reservado_ate = NULL,
        conteudo = CASE WHEN $destino::varchar = 'pendente' THEN conteudo ELSE NULL END,
        finalizado_em = CASE WHEN $destino::varchar = 'pendente' THEN NULL ELSE statement_timestamp() END,
        proxima_tentativa_em = CASE WHEN $proxima::integer IS NULL THEN proxima_tentativa_em
          ELSE LEAST(statement_timestamp() + $proxima::integer * interval '1 millisecond', expira_em) END
      WHERE id = $id AND estado = 'processando' AND tentativas = $tentativas
    `, { bind: { id, tentativas, destino, codigo, proxima } });
    if (codigo) registrarFalha(registro, codigo);
  }

  return {
    async processarFila() {
      if (!chaveFila || !transporte?.enviar) return;
      await encerrarAbandonados();
      for (let i = 0; i < TAMANHO_LOTE; i++) {
        const registro = await reservar();
        if (!registro) break;
        await finalizar(registro, await enviar(registro));
      }
    },
  };
}

module.exports = { criarServicoEmails, criarProcessadorEmails, TIPOS_EMAIL };
