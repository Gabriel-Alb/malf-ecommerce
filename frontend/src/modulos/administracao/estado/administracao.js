export function criarModuloAdministracao(servicos) {
  const estadoInicial = () => ({ painel: null, carregando: false, erro: "" });
  let pendente;
  return {
    namespaced: true,
    state: estadoInicial,
    mutations: {
      definirDados(estado, dados) {
        Object.assign(estado, dados);
      },
      limpar(estado) {
        Object.assign(estado, estadoInicial());
      },
    },
    actions: {
      carregar({ state, rootState, commit, dispatch }, forcar) {
        if (!servicos.administracao)
          return dispatch("carregarDadosLoja", undefined, { root: true });
        const sessao = rootState.autenticacao.sessao;
        if (!sessao || sessao.perfil !== "administrador") return;
        if (pendente && pendente.sessao === sessao && !forcar)
          return pendente.promessa;
        if (state.painel && !forcar) return;
        commit("definirDados", { carregando: true, erro: "" });
        const vigente = () =>
          pendente &&
          pendente.promessa === promessa &&
          rootState.autenticacao.sessao === sessao;
        const promessa = servicos.administracao
          .carregar()
          .then((dados) => {
            if (vigente())
              commit("definirDados", { painel: dados, carregando: false });
          })
          .catch((erro) => {
            if (vigente())
              commit("definirDados", { erro: erro.message, carregando: false });
          })
          .finally(() => {
            if (pendente && pendente.promessa === promessa) pendente = null;
          });
        pendente = { promessa, sessao };
        return promessa;
      },
      listar({ rootGetters }, dados) {
        if (!rootGetters["autenticacao/administrador"])
          throw new Error("Acesso restrito à administração.");
        return servicos.administracao.listar(dados);
      },
      consultar({ rootGetters }, dados) {
        if (!rootGetters["autenticacao/administrador"])
          throw new Error("Acesso restrito à administração.");
        return servicos.administracao.consultar(dados);
      },
      reconciliarPagamento({ rootGetters }, id) {
        if (!rootGetters['autenticacao/administrador'])
          throw new Error('Acesso restrito à administração.')
        return servicos.administracao.reconciliarPagamento(id)
      },
      sincronizarRastreamento({ rootGetters }, id) {
        if (!rootGetters['autenticacao/administrador'])
          throw new Error('Acesso restrito à administração.')
        return servicos.administracao.sincronizarRastreamento(id)
      },
      salvarCupom({ rootGetters }, dados) {
        if (!rootGetters["autenticacao/administrador"])
          throw new Error("Acesso restrito à administração.");
        return servicos.administracao.salvarCupom(dados);
      },
      async salvarCategoria({ dispatch, rootGetters, rootState }, dados) {
        if (!rootGetters["autenticacao/administrador"])
          throw new Error("Acesso restrito à administração.");
        await servicos.categorias.salvar(dados);
        if (rootState.simulacao)
          await dispatch("produtos/carregarCategorias", true, { root: true });
        else
          dispatch("produtos/invalidarCategorias", undefined, { root: true });
      },
      async removerCategoria({ dispatch, rootGetters, rootState }, id) {
        if (!rootGetters["autenticacao/administrador"])
          throw new Error("Acesso restrito à administração.");
        await servicos.categorias.remover(id);
        if (rootState.simulacao)
          await dispatch("produtos/carregarCategorias", true, { root: true });
        else
          dispatch("produtos/invalidarCategorias", undefined, { root: true });
      },
    },
  };
}
