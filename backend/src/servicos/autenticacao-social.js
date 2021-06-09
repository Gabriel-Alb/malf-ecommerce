const {
  createCipheriv, createDecipheriv, createHash, randomBytes,
} = require("crypto");
const { Op } = require("sequelize");
const ErroAplicacao = require("../utilitarios/erros");
const { normalizarEmail } = require("../validacoes/autenticacao");
const { criarProvedoresSociais, hash, invalido, indisponivel } = require("./provedores-sociais");

const aleatorio = () => randomBytes(32).toString("hex");
const hexadecimal = /^[a-f0-9]{64}$/;
const DURACAO = 10 * 60000;
const CONFLITOS_IDENTIDADE = new Set([
  "usuarios_email_key", "identidades_sociais_emissor_sujeito_key",
  "identidades_sociais_usuario_id_provedor_key",
]);

function criarCofre(segredo) {
  const chave = createHash("sha256").update("malf-social-v1\0" + segredo).digest();
  return {
    cifrar(valor, contexto) {
      const iv = randomBytes(12);
      const cifra = createCipheriv("aes-256-gcm", chave, iv);
      cifra.setAAD(Buffer.from(contexto));
      return Buffer.concat([
        iv, cifra.update(JSON.stringify(valor)), cifra.final(), cifra.getAuthTag(),
      ]).toString("base64");
    },
    ler(valor, contexto) {
      const dados = Buffer.from(valor, "base64");
      const cifra = createDecipheriv("aes-256-gcm", chave, dados.slice(0, 12));
      cifra.setAAD(Buffer.from(contexto));
      cifra.setAuthTag(dados.slice(-16));
      return JSON.parse(Buffer.concat([cifra.update(dados.slice(12, -16)), cifra.final()]));
    },
  };
}

function exigeVinculo() {
  return new ErroAplicacao(409, "social-vinculo-necessario",
    "Entre com a senha da sua conta e vincule o provedor em Minha conta.");
}

function nomeApple(valor) {
  if (typeof valor !== "string" || valor.length > 1500) return "";
  try {
    const { name: nome } = JSON.parse(valor);
    return [nome?.firstName, nome?.lastName]
      .filter((parte) => typeof parte === "string")
      .join(" ").replace(/\p{Cc}/gu, "").trim().slice(0, 100);
  } catch {
    return "";
  }
}

function criarServicoSocial(banco, ambiente, autenticacao, transporte) {
  const { Usuario, IdentidadeSocial, TransacaoSocial } = banco.models;
  const provedores = criarProvedoresSociais(ambiente.social, transporte);
  const cofre = criarCofre(ambiente.segredo);

  function obterProvedor(provedor) {
    if (!Object.prototype.hasOwnProperty.call(provedores, provedor)) throw indisponivel();
    return provedores[provedor];
  }

  function vigente(provedor) {
    return { provedor, consumidoEm: null, expiraEm: { [Op.gt]: banco.fn("clock_timestamp") } };
  }

  async function iniciar(provedor, sessaoId, contextoVinculo = null) {
    const integracao = obterProvedor(provedor);
    const estado = aleatorio();
    const nonce = aleatorio();
    const estadoHash = hash(estado);
    const verificador = provedor === "google" ? aleatorio() : null;
    await TransacaoSocial.create({
      provedor, estadoHash, contextoVinculo,
      navegadorHash: hash(sessaoId), nonceHash: hash(nonce),
      verificadorPkceCifrado: verificador ? cofre.cifrar(verificador, estadoHash) : null,
      expiraEm: new Date(Date.now() + DURACAO),
    });
    return integracao.autorizar(estado, nonce, verificador);
  }

  async function registrarIdentidade(provedor, identidade, nome, contexto) {
    const where = { emissor: identidade.emissor, sujeito: identidade.sujeito };
    const verificarConta = (usuario) => {
      if (!usuario?.ativo || usuario.perfil !== "cliente") throw invalido();
      return usuario;
    };
    const registrar = () => banco.transaction(async (transaction) => {
      const opcoes = { transaction, lock: transaction.LOCK.UPDATE };
      if (contexto) {
        const usuario = verificarConta(await Usuario.findByPk(contexto.usuarioId, opcoes));
        if (usuario.versaoSessao !== contexto.versaoSessao) throw invalido();
        const vinculada = await IdentidadeSocial.findOne({
          where: { usuarioId: usuario.id, provedor }, transaction,
        });
        if (vinculada?.emissor === where.emissor && vinculada.sujeito === where.sujeito)
          return usuario;
        if (vinculada || await IdentidadeSocial.findOne({ where, transaction }))
          throw exigeVinculo();
        await IdentidadeSocial.create({ ...where, provedor, usuarioId: usuario.id }, { transaction });
        return usuario;
      }

      const vinculada = await IdentidadeSocial.findOne({ where, transaction });
      if (vinculada) return verificarConta(await Usuario.findByPk(vinculada.usuarioId, opcoes));
      const email = normalizarEmail(identidade.email);
      if (!email) throw invalido();
      if (await Usuario.findOne({ where: { email }, transaction })) throw exigeVinculo();
      const usuario = await Usuario.create({
        nome: nome || "Cliente MALF", email, perfil: "cliente",
        emailVerificadoEm: identidade.emailAutoritativo ? new Date() : null,
      }, { transaction });
      await IdentidadeSocial.create({ ...where, provedor, usuarioId: usuario.id }, { transaction });
      await autenticacao.registrarContaSocial(usuario, transaction);
      return usuario;
    });

    try {
      return await registrar();
    } catch (erro) {
      if (!CONFLITOS_IDENTIDADE.has(erro.parent?.constraint)) throw erro;
      try {
        return await registrar();
      } catch (repeticao) {
        if (CONFLITOS_IDENTIDADE.has(repeticao.parent?.constraint)) throw exigeVinculo();
        throw repeticao;
      }
    }
  }

  async function concluir(provedor, sessaoId, sessao, marcador, dados = {}) {
    const integracao = obterProvedor(provedor);
    if (typeof marcador !== "string" || !hexadecimal.test(marcador)) throw invalido();
    const marcadorHash = hash(marcador);
    const apple = provedor === "apple";
    const registro = await banco.transaction(async (transaction) => {
      const desafio = await TransacaoSocial.findOne({
        where: {
          ...vigente(provedor), navegadorHash: hash(sessaoId),
          [apple ? "retornoHash" : "estadoHash"]: marcadorHash,
        },
        lock: transaction.LOCK.UPDATE, transaction,
      });
      if (!desafio) throw invalido();
      const contexto = desafio.contextoVinculo;
      if (contexto
        ? contexto.usuarioId !== sessao.usuarioId || contexto.versaoSessao !== sessao.versaoSessao
        : sessao.usuarioId) throw invalido();
      const valores = {
        contexto, nonceHash: desafio.nonceHash,
        dados: apple ? cofre.ler(desafio.retornoCifrado, marcadorHash) : dados,
        verificador: apple ? null : cofre.ler(desafio.verificadorPkceCifrado, desafio.estadoHash),
      };
      await desafio.update({
        consumidoEm: banco.fn("clock_timestamp"),
        contextoVinculo: null, verificadorPkceCifrado: null,
        retornoHash: null, retornoCifrado: null,
      }, { transaction });
      return valores;
    });

    if (["user_cancelled_authorize", "access_denied"].includes(registro.dados.error))
      throw new ErroAplicacao(400, "social-cancelado", "A autorização foi cancelada.");
    if (registro.dados.error) throw indisponivel();
    const codigo = registro.dados.code;
    if (typeof codigo !== "string" || !codigo || codigo.length > 4096) throw invalido();
    const identidade = await integracao.validar(codigo, registro, registro.verificador);
    const usuario = await registrarIdentidade(
      provedor, identidade, apple ? nomeApple(registro.dados.user) : "", registro.contexto,
    );
    return { usuario, vinculada: Boolean(registro.contexto) };
  }

  return {
    disponiveis: () => Object.keys(provedores),
    async vinculos(usuario) {
      const identidades = await IdentidadeSocial.findAll({
        where: { usuarioId: usuario.id }, attributes: ["provedor"], order: [["provedor", "ASC"]],
      });
      const conta = usuario.perfil === "cliente" && await Usuario.unscoped().findByPk(
        usuario.id, { attributes: ["senhaHash"] },
      );
      return {
        vinculados: identidades.map(({ provedor }) => provedor),
        podeVincular: Boolean(conta?.senhaHash),
      };
    },
    iniciar,
    async iniciarVinculo(provedor, sessaoId, usuario, dados) {
      obterProvedor(provedor);
      if (usuario.perfil !== "cliente") throw invalido();
      const confirmado = await autenticacao.entrar({ email: usuario.email, senha: dados?.senha });
      if (confirmado.id !== usuario.id || confirmado.versaoSessao !== usuario.versaoSessao)
        throw invalido();
      return iniciar(provedor, sessaoId, { usuarioId: confirmado.id, versaoSessao: confirmado.versaoSessao });
    },
    async prepararRetornoApple(dados) {
      obterProvedor("apple");
      const { state, code, user, error } = dados || {};
      if (typeof state !== "string" || !hexadecimal.test(state) ||
          [code, user, error].some((valor) => valor !== undefined && typeof valor !== "string"))
        throw invalido();
      const ticket = aleatorio();
      const retornoHash = hash(ticket);
      const [atualizadas] = await TransacaoSocial.update({
        retornoHash, retornoCifrado: cofre.cifrar({ code, user, error }, retornoHash),
      }, { where: { ...vigente("apple"), estadoHash: hash(state), retornoHash: null } });
      if (!atualizadas) throw invalido();
      return ticket;
    },
    concluir,
  };
}

module.exports = criarServicoSocial;
