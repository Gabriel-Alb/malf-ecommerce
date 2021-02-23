const ErroAplicacao = require("../utilitarios/erros");

function sessaoObrigatoria() {
  return new ErroAplicacao(401, "sessao-necessaria", "Entre para continuar.");
}

function consultarUsuario(Usuario) {
  return async (requisicao, resposta, seguir) => {
    const { usuarioId, versaoSessao } = requisicao.session;
    if (!usuarioId) return seguir();
    try {
      const usuario = await Usuario.findByPk(usuarioId);
      if (usuario?.ativo && usuario.versaoSessao === versaoSessao) {
        requisicao.usuario = usuario;
        return seguir();
      }
      return encerrarSessao(requisicao, resposta, seguir);
    } catch (erro) {
      return seguir(erro);
    }
  };
}

function exigirUsuario(requisicao, resposta, seguir) {
  return seguir(requisicao.usuario ? undefined : sessaoObrigatoria());
}

function limparCookie(resposta) {
  resposta.clearCookie("malf.sid", { path: "/api/v1" });
}

function encerrarSessao(requisicao, resposta, concluir) {
  requisicao.session.destroy((erro) => {
    if (!erro) limparCookie(resposta);
    concluir(erro);
  });
}

function perfilPublico({ id, nome, email, perfil, emailVerificadoEm }) {
  return {
    id,
    nome,
    email,
    perfil,
    emailVerificado: Boolean(emailVerificadoEm),
  };
}

module.exports = {
  consultarUsuario,
  exigirUsuario,
  encerrarSessao,
  limparCookie,
  perfilPublico,
  sessaoObrigatoria,
};
