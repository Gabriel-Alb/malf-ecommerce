const { QueryTypes } = require("sequelize");
const ErroAplicacao = require("../utilitarios/erros");
const { estornoAberto } = require("./financeiro");
const { normalizarEventos } = require("./eventos-correios");

const ETAPAS = {
  pago: "aguardando-preparacao",
  preparando: "preparando",
  "aguardando-envio": "aguardando-postagem",
};
const SITUACOES = [
  ...Object.values(ETAPAS), "aguardando-pagamento", "bloqueado", "postado",
  "transito", "entregue", "devolvido", "cancelado",
];
const EM_CURSO = ["postado", "transito"];
const OCORRENCIAS = "'atraso','tentativa-entrega','devolucao','devolvido','ocorrencia'";
const COM_ENVIO = `FROM pedidos p JOIN envios e ON e.pedido_id = p.id
  LEFT JOIN pagamentos "Pagamento" ON "Pagamento".pedido_id = p.id`;
const MOTIVO = `CASE
  WHEN "Pagamento".situacao IS DISTINCT FROM 'aprovado'
    OR "Pagamento".valor_centavos IS DISTINCT FROM p.total_centavos
    OR ("Pagamento".provedor = 'mercado_pago'
      AND ("Pagamento".aprovado_em IS NULL OR "Pagamento".pagamento_externo IS NULL))
    OR "Pagamento".divergencia IS NOT NULL THEN 'pagamento'
  WHEN ${estornoAberto} THEN 'estorno'
  WHEN e.transportadora <> 'correios' OR e.modalidade IS DISTINCT FROM p.frete->>'codigo'
    OR COALESCE(p.endereco->>'cep', '') !~ '^[0-9]{5}-?[0-9]{3}$'
    OR replace(p.endereco->>'cep', '-', '') = '00000000'
    OR COALESCE(btrim(p.endereco->>'rua'), '') = ''
    OR COALESCE(btrim(p.endereco->>'numero'), '') = ''
    OR COALESCE(btrim(p.endereco->>'cidade'), '') = ''
    OR COALESCE(p.endereco->>'estado', '') !~ '^[A-Z]{2}$' THEN 'entrega'
  WHEN NOT EXISTS (SELECT 1 FROM itens_pedidos i WHERE i.pedido_id = p.id)
    OR EXISTS (
      SELECT 1 FROM itens_pedidos i LEFT JOIN reservas_estoque r ON r.item_pedido_id = i.id
      WHERE i.pedido_id = p.id AND (r.situacao IS DISTINCT FROM 'confirmada' OR r.finalizada_em IS NULL
        OR r.quantidade IS DISTINCT FROM i.quantidade OR r.variacao_id IS DISTINCT FROM i.variacao_identificador)
    ) THEN 'estoque'
  END`;
const SITUACAO = `CASE
  WHEN p.situacao = 'excecao-financeira' AND e.situacao IN ('pendente','cancelado') THEN 'bloqueado'
  WHEN e.situacao <> 'pendente' THEN e.situacao
  WHEN p.situacao = 'aguardando-pagamento' THEN p.situacao
  WHEN p.situacao IN ('cancelado','expirado') THEN 'cancelado'
  WHEN (${MOTIVO}) IS NOT NULL THEN 'bloqueado'
  WHEN p.situacao = 'pago' THEN 'aguardando-preparacao'
  WHEN p.situacao = 'preparando' THEN 'preparando'
  WHEN p.situacao = 'aguardando-envio' THEN 'aguardando-postagem'
  ELSE 'bloqueado' END`;

function criarExpedicao(banco) {
  const { Envio, MovimentacaoEnvio } = banco.models;

  async function motivoBloqueio(pedido, envio, transaction) {
    if (!ETAPAS[pedido.situacao] || envio?.situacao !== "pendente") return null;
    const [linha] = await banco.query(`SELECT ${MOTIVO} AS motivo ${COM_ENVIO} WHERE p.id = $id`, {
      bind: { id: pedido.id }, type: QueryTypes.SELECT, transaction,
    });
    return linha.motivo;
  }

  async function listar({ pagina, porPagina, busca, situacao, modalidade, ocorrencias }) {
    const [linha] = await banco.query(`
      WITH filas AS (
        SELECT p.id, p.numero, p.criado_em AS "criadoEm", p.cliente->>'nome' AS cliente,
          e.modalidade, e.codigo_rastreamento AS "codigoRastreamento",
          ${SITUACAO} AS situacao,
          EXISTS (SELECT 1 FROM movimentacoes_envios m WHERE m.envio_id = e.id
            AND m.origem = 'correios' AND m.tipo IN (${OCORRENCIAS})) AS "temOcorrencias"
        ${COM_ENVIO}
      ), filtrados AS (
        SELECT * FROM filas WHERE ($situacao = '' OR situacao = $situacao)
          AND ($modalidade = '' OR modalidade = $modalidade)
          AND (NOT $ocorrencias OR "temOcorrencias")
          AND ($busca = '' OR numero ILIKE $busca OR cliente ILIKE $busca
            OR "codigoRastreamento" ILIKE $busca)
      )
      SELECT (SELECT COUNT(*)::int FROM filtrados) AS total,
        (SELECT COALESCE(jsonb_object_agg(situacao, total), '{}'::jsonb)
          FROM (SELECT situacao, COUNT(*)::int AS total FROM filas GROUP BY situacao) contagens) AS resumo,
        (SELECT COALESCE(jsonb_agg(to_jsonb(pagina) ORDER BY pagina."criadoEm" DESC, pagina.id::bigint DESC), '[]'::jsonb)
          FROM (SELECT id::text, numero, cliente, situacao, modalidade, "codigoRastreamento", "criadoEm", "temOcorrencias"
            FROM filtrados ORDER BY "criadoEm" DESC, filtrados.id DESC LIMIT $limite OFFSET $inicio) pagina) AS itens
    `, {
      bind: {
        situacao, modalidade, ocorrencias: ocorrencias === "sim",
        busca: busca ? "%" + busca.replace(/[\\%_]/g, "\\$&") + "%" : "",
        limite: porPagina, inicio: (pagina - 1) * porPagina,
      },
      type: QueryTypes.SELECT,
    });
    return { ...linha, pagina, porPagina };
  }

  async function consultar(pedido, administrativo, transaction) {
    const { envio } = pedido;
    if (!envio) return null;
    const consulta = {
      where: { envioId: envio.id },
      order: [["ocorridoEm", "DESC"], ["id", "DESC"]],
      transaction,
    };
    const excecao = pedido.situacao === "excecao-financeira" &&
      ["pendente", "cancelado"].includes(envio.situacao);
    let bloqueio = null;
    if (administrativo)
      bloqueio = excecao ? "pagamento" : await motivoBloqueio(pedido, envio, transaction);
    let situacao = envio.situacao;
    if (bloqueio || excecao) situacao = "bloqueado";
    else if (situacao === "pendente") situacao = ETAPAS[pedido.situacao] || "aguardando-pagamento";
    const dados = {
      situacao,
      modalidade: envio.modalidade,
      codigoRastreamento: envio.codigoRastreamento || "",
      postadoEm: envio.postadoEm,
      entregueEm: envio.entregueEm,
      rastreamentoAtualizadoEm: envio.rastreamentoAtualizadoEm,
    };
    if (!administrativo) {
      const ultimaAtualizacao = envio.codigoRastreamento && await MovimentacaoEnvio.findOne({
        ...consulta, where: { ...consulta.where, origem: "correios" },
        attributes: ["tipo", "descricao", "ocorridoEm"],
      });
      return { ...dados, ultimaAtualizacao: ultimaAtualizacao || null };
    }
    const historico = await MovimentacaoEnvio.findAll({
      ...consulta,
      attributes: ["id", "tipo", "origem", "descricao", "localizacao", "usuarioId", "ocorridoEm"],
      include: [{ association: "operador", attributes: ["nome"] }],
    });
    const postagem = historico.find(evento => evento.tipo === "postado" && evento.origem !== "correios");
    return {
      ...dados, bloqueio, historico, responsavelId: envio.responsavelId,
      responsavelNome: postagem?.operador?.nome || null,
    };
  }

  function registrar(envio, tipo, ocorridoEm, transaction, usuarioId) {
    return MovimentacaoEnvio.create({
      envioId: envio.id, chave: tipo, tipo, ocorridoEm, usuarioId,
      origem: usuarioId == null ? "sistema" : "administracao",
    }, { transaction });
  }

  async function codigoParaSincronizar(pedidoId) {
    const envio = await Envio.findOne({ where: { pedidoId } });
    if (!envio) throw new ErroAplicacao(404, "recurso-inexistente", "Pedido não encontrado.");
    if (!envio.codigoRastreamento || envio.transportadora !== "correios" ||
      ![...EM_CURSO, "entregue", "devolvido"].includes(envio.situacao))
      throw new ErroAplicacao(409, "rastreamento-indisponivel", "Registre a postagem antes de atualizar o rastreamento.");
    return envio.codigoRastreamento;
  }

  async function aplicarRastreamento({ pedido, envio }, rastro, transaction) {
    if (rastro.codigo !== envio?.codigoRastreamento || envio.transportadora !== "correios" ||
        ![...EM_CURSO, "entregue", "devolvido"].includes(envio.situacao))
      throw new ErroAplicacao(409, "rastreamento-alterado", "O envio foi alterado. Consulte o pedido novamente.");
    const eventos = normalizarEventos(rastro.eventos);
    const opcoes = { transaction };
    await MovimentacaoEnvio.bulkCreate(eventos.map(evento => ({ ...evento, envioId: envio.id })), {
      ...opcoes, ignoreDuplicates: true,
    });
    const estados = await MovimentacaoEnvio.findAll({
      ...opcoes, attributes: ["ocorridoEm", "tipo"],
      where: { envioId: envio.id, chave: eventos.map(evento => evento.chave), tipo: ["transito", "entregue", "devolvido"] },
      order: [["ocorridoEm", "ASC"], ["chave", "ASC"]],
    });
    const dados = { rastreamentoAtualizadoEm: new Date() };
    let destino = envio.situacao;
    let ultimoEstado = envio.ultimoEstadoCorreiosEm;
    const criadoEm = Math.floor(pedido.criadoEm / 1000) * 1000;
    for (const evento of estados) {
      if (!EM_CURSO.includes(destino)) break;
      if (evento.ocorridoEm < criadoEm || (ultimoEstado && evento.ocorridoEm < ultimoEstado)) continue;
      ultimoEstado = evento.ocorridoEm;
      destino = evento.tipo;
    }
    dados.situacao = destino;
    dados.ultimoEstadoCorreiosEm = ultimoEstado;
    if (destino === "entregue" && EM_CURSO.includes(envio.situacao)) {
      dados.entregueEm = new Date(Math.max(ultimoEstado, envio.postadoEm));
      if (pedido.situacao === "enviado") await pedido.update({ situacao: "entregue" }, opcoes);
    }
    await envio.update(dados, opcoes);
  }

  return { listar, consultar, motivoBloqueio, registrar, codigoParaSincronizar, aplicarRastreamento };
}

module.exports = { criarExpedicao, SITUACOES, EM_CURSO };
