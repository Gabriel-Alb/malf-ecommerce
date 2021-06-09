const { createHash, randomBytes } = require("crypto");
const bcrypt = require("bcrypt");
const { Op } = require("sequelize");
const ErroAplicacao = require("../utilitarios/erros");
const { sessaoObrigatoria } = require("../intermediarios/autenticacao");
const {
  codigoInvalido,
  normalizarEmail,
  senhaValida,
} = require("../validacoes/autenticacao");

const { TIPOS_EMAIL } = require("./notificacoes-email");

const CUSTO_BCRYPT = 12;
const { VERIFICACAO, RECUPERACAO: REDEFINICAO } = TIPOS_EMAIL;
const DURACOES = { [VERIFICACAO]: 24 * 3600000, [REDEFINICAO]: 30 * 60000 };

function hashCodigo(codigo) {
  return createHash("sha256").update(codigo).digest("hex");
}

function criarServicoAutenticacao(
  banco,
  { Usuario, TokenUsuario },
  emails,
) {
  let hashAlternativo;
  async function corresponde(senha, senhaHash) {
    if (!hashAlternativo)
      hashAlternativo = bcrypt.hash(
        randomBytes(32).toString("hex"),
        CUSTO_BCRYPT,
      );
    const alternativo = await hashAlternativo;
    return bcrypt.compare(senha, senhaHash || alternativo);
  }

  function invalidarCodigos(usuarioId, finalidade, transaction) {
    return TokenUsuario.update(
      { usadoEm: banco.fn("clock_timestamp") },
      {
        where: { usuarioId, finalidade, usadoEm: null },
        transaction,
      },
    );
  }

  async function emitirCodigo(usuario, finalidade, transaction) {
    const usuarioId = usuario.id;
    const codigo = randomBytes(32).toString("hex");
    await invalidarCodigos(usuarioId, finalidade, transaction);
    const token = await TokenUsuario.create(
      {
        usuarioId,
        finalidade,
        codigoHash: hashCodigo(codigo),
        expiraEm: new Date(Date.now() + DURACOES[finalidade]),
      },
      { transaction },
    );
    await emails.conta(finalidade, usuario, transaction, { token, codigo });
  }

  async function usarCodigo(codigo, finalidade, operar) {
    const dados = { codigoHash: hashCodigo(codigo), finalidade, usadoEm: null };
    const token = await TokenUsuario.findOne({
      where: { ...dados, expiraEm: { [Op.gt]: banco.fn("clock_timestamp") } },
    });
    if (!token) throw codigoInvalido();
    await banco.transaction(async (transaction) => {
      // Todas as operações desta conta bloqueiam primeiro o usuário e depois seus tokens.
      const usuario = await Usuario.findByPk(token.usuarioId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!usuario?.ativo) throw codigoInvalido();
      const [consumidos] = await TokenUsuario.update(
        { usadoEm: banco.fn("clock_timestamp") },
        {
          where: {
            ...dados,
            id: token.id,
            expiraEm: { [Op.gt]: banco.fn("clock_timestamp") },
          },
          transaction,
        },
      );
      if (!consumidos) throw codigoInvalido();
      await operar(usuario, transaction);
    });
  }

  async function solicitarCodigo(where, finalidade, permitir) {
    await banco.transaction(async (transaction) => {
      const usuario = await Usuario.findOne({
        where,
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (usuario?.ativo && permitir(usuario)) await emitirCodigo(usuario, finalidade, transaction);
    });
  }

  async function atualizarSenha(usuario, senha, transaction) {
    const versao = usuario.versaoSessao + 1;
    await usuario.update({ senhaHash: await bcrypt.hash(senha, CUSTO_BCRYPT) }, { transaction });
    await invalidarCodigos(usuario.id, REDEFINICAO, transaction);
    await emails.conta(TIPOS_EMAIL.SENHA_ALTERADA, usuario, transaction, { versao });
  }

  return {
    async cadastrar({ nome, email, senha }) {
      // Mesmo custo de bcrypt e mesma resposta pública para cadastros repetidos.
      const senhaHash = await bcrypt.hash(senha, CUSTO_BCRYPT);
      const unique = "usuarios_email_key";
      try {
        await banco.transaction(async (transaction) => {
          const usuario = await Usuario.create(
            { nome, email, senhaHash, perfil: "cliente" },
            { transaction },
          );
          await emails.conta(TIPOS_EMAIL.BOAS_VINDAS, usuario, transaction);
          await emitirCodigo(usuario, VERIFICACAO, transaction);
        });
      } catch (erro) {
        if (erro.parent?.constraint !== unique) throw erro;
      }
    },

    async registrarContaSocial(usuario, transaction) {
      await emails.conta(TIPOS_EMAIL.BOAS_VINDAS, usuario, transaction);
      if (!usuario.emailVerificadoEm) await emitirCodigo(usuario, VERIFICACAO, transaction);
    },

    async entrar(dados) {
      const email = normalizarEmail(dados.email);
      const senha = dados.senha;
      const usuario = email
        ? await Usuario.unscoped().findOne({ where: { email } })
        : null;
      const senhaAceitavel = senhaValida(senha, 1);
      const correspondeSenha = await corresponde(
        senhaAceitavel ? senha : "entrada-invalida",
        usuario?.senhaHash,
      );
      if (
        !senhaAceitavel ||
        !correspondeSenha ||
        !usuario?.ativo ||
        !usuario.senhaHash
      ) {
        throw new ErroAplicacao(
          401,
          "credenciais-invalidas",
          "E-mail ou senha inválidos.",
        );
      }
      return usuario;
    },

    recuperar(email) {
      // O trabalho e a entrega são processados em segundo plano para toda solicitação aceita.
      solicitarCodigo(
        { email, senhaHash: { [Op.ne]: null } },
        REDEFINICAO,
        () => true,
      ).catch(() =>
        console.error("Falha ao processar uma solicitação de recuperação."),
      );
    },

    reenviarVerificacao(usuarioId) {
      return solicitarCodigo(
        { id: usuarioId },
        VERIFICACAO,
        (usuario) => !usuario.emailVerificadoEm,
      );
    },

    redefinir(codigo, senha) {
      return usarCodigo(codigo, REDEFINICAO, async (usuario, transaction) => {
        await atualizarSenha(usuario, senha, transaction);
      });
    },

    verificar(codigo) {
      return usarCodigo(codigo, VERIFICACAO, async (usuario, transaction) => {
        if (!usuario.emailVerificadoEm)
          await usuario.update(
            { emailVerificadoEm: new Date() },
            { transaction },
          );
        await invalidarCodigos(usuario.id, VERIFICACAO, transaction);
      });
    },

    async alterarSenha(sessao, { senhaAtual, senha }) {
      await banco.transaction(async (transaction) => {
        const usuario = await Usuario.unscoped().findByPk(sessao.id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!usuario?.ativo || usuario.versaoSessao !== sessao.versaoSessao)
          throw sessaoObrigatoria();
        const correspondeSenha = await corresponde(
          senhaAtual,
          usuario.senhaHash,
        );
        if (!correspondeSenha || !usuario.senhaHash) {
          throw new ErroAplicacao(
            422,
            "senha-atual-invalida",
            "A senha atual está incorreta.",
            {
              senhaAtual: "Confira a senha atual.",
            },
          );
        }
        await atualizarSenha(usuario, senha, transaction);
      });
    },
  };
}

module.exports = { criarServicoAutenticacao, CUSTO_BCRYPT };
