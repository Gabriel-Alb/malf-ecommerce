const { identificarNavegador } = require("./carrinho");
const { emitirDesafio } = require("../intermediarios/csrf");
const {
  encerrarSessao,
  perfilPublico,
} = require("../intermediarios/autenticacao");
const {
  validarCadastro,
  validarEmail,
  validarCodigo,
  validarNovaSenha,
  validarCampos,
} = require("../validacoes/autenticacao");

function obterCsrf(requisicao, resposta, seguir) {
  if (requisicao.session.csrf)
    return resposta.json({ csrf: requisicao.session.csrf });
  const csrf = emitirDesafio(requisicao.session);
  requisicao.session.save((erro) => {
    if (erro) return seguir(erro);
    return resposta.json({ csrf });
  });
}

function obterSessao(requisicao, resposta) {
  return resposta.json({
    sessao: requisicao.usuario ? perfilPublico(requisicao.usuario) : null,
  });
}

function socialIndisponivel(urlFrontend) {
  return (requisicao, resposta) => {
    resposta
      .set("Cache-Control", "no-store")
      .redirect(303, urlFrontend + "/#/autenticacao/retorno?erro=autenticacao");
  };
}

async function estabelecerSessao(requisicao, usuario, segredo) {
  const { usuarioId, origemCarrinho } = requisicao.session;
  const origem = usuarioId
    ? usuarioId === usuario.id ? origemCarrinho : null
    : identificarNavegador(segredo, requisicao.sessionID);
  await new Promise((resolver, rejeitar) => {
    requisicao.session.regenerate((erro) => erro ? rejeitar(erro) : resolver());
  });
  if (origem) requisicao.session.origemCarrinho = origem;
  requisicao.session.usuarioId = usuario.id;
  requisicao.session.versaoSessao = usuario.versaoSessao;
  await new Promise((resolver, rejeitar) => {
    requisicao.session.save((erro) => erro ? rejeitar(erro) : resolver());
  });
}

function criarControladorAutenticacao(servico, segredo) {
  return {
    async cadastrar(requisicao, resposta) {
      await servico.cadastrar(validarCadastro(requisicao.body));
      resposta.status(201).json({});
    },

    async entrar(requisicao, resposta) {
      const usuario = await servico.entrar(requisicao.body);
      await estabelecerSessao(requisicao, usuario, segredo);
      return resposta.json({ sessao: perfilPublico(usuario) });
    },

    sair(requisicao, resposta, seguir) {
      encerrarSessao(requisicao, resposta, (erro) => {
        if (erro) return seguir(erro);
        return resposta.status(204).end();
      });
    },

    recuperar(requisicao, resposta) {
      servico.recuperar(validarEmail(requisicao.body));
      resposta.status(204).end();
    },

    async redefinir(requisicao, resposta) {
      const codigo = validarCodigo(requisicao.body);
      const campos = {};
      validarNovaSenha(requisicao.body, campos);
      validarCampos(campos);
      await servico.redefinir(codigo, requisicao.body.senha);
      resposta.status(204).end();
    },

    async verificar(requisicao, resposta) {
      await servico.verificar(validarCodigo(requisicao.body));
      resposta.status(204).end();
    },

    async reenviarVerificacao(requisicao, resposta) {
      await servico.reenviarVerificacao(requisicao.usuario.id);
      resposta.status(204).end();
    },
  };
}

module.exports = {
  obterCsrf,
  obterSessao,
  socialIndisponivel,
  estabelecerSessao,
  criarControladorAutenticacao,
};
