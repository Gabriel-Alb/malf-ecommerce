export function criarModuloNotificacoes(servico) {
  return {
    namespaced: true,
    state: () => ({ itens: [] }),
    getters: {
      quantidadeNaoLidas: ({ itens }, getters, raiz) =>
        raiz.simulacao
          ? itens.filter((item) => !item.lida).length
          : (raiz.administracao.painel || {}).notificacoesNaoLidas || 0,
    },
    actions: {
      async marcarComoLida({ commit, dispatch, rootState }, id) {
        const resposta = await servico.marcarComoLida(id);
        if (resposta)
          commit("definirDadosLoja", resposta.dadosLoja, { root: true });
        if (!rootState.simulacao)
          await dispatch("administracao/carregar", true, { root: true });
      },
      async marcarTodasComoLidas({ commit, dispatch, rootState }) {
        const resposta = await servico.marcarTodasComoLidas();
        if (resposta)
          commit("definirDadosLoja", resposta.dadosLoja, { root: true });
        if (!rootState.simulacao)
          await dispatch("administracao/carregar", true, { root: true });
      },
    },
  };
}
