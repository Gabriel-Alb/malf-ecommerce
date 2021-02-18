const {
  limparCookie,
  perfilPublico,
  sessaoObrigatoria,
} = require("../intermediarios/autenticacao");
const {
  validarPerfil,
  validarAlteracaoSenha,
} = require("../validacoes/usuarios");

function criarControladorUsuarios(Usuario, autenticacao) {
  return {
    consultar(requisicao, resposta) {
      resposta.json(perfilPublico(requisicao.usuario));
    },

    async atualizar(requisicao, resposta) {
      const nome = validarPerfil(requisicao.body);
      const { id, versaoSessao } = requisicao.usuario;
      const [quantidade, [usuario]] = await Usuario.update(
        { nome },
        {
          where: { id, versaoSessao, ativo: true },
          returning: true,
        },
      );
      if (!quantidade) throw sessaoObrigatoria();
      resposta.json(perfilPublico(usuario));
    },

    async alterarSenha(requisicao, resposta) {
      validarAlteracaoSenha(requisicao.body);
      await autenticacao.alterarSenha(requisicao.usuario, requisicao.body);
      delete requisicao.session;
      limparCookie(resposta);
      resposta.status(204).end();
    },
  };
}

module.exports = criarControladorUsuarios;
