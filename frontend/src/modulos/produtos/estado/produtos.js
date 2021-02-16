import { buscarProduto } from "../utilitarios/produtos";

export function criarModuloProdutos(servico, catalogo, categorias) {
  let pendente;
  let categoriasPendentes;
  return {
    namespaced: true,
    state: () => ({
      itens: [],
      categorias: [],
      categoriasCarregadas: false,
      erroCategorias: "",
      carregando: true,
      erro: "",
    }),
    getters: {
      ativos: ({ itens }) =>
        itens.filter((produto) => produto.ativo && produto.publicado !== false),
      porId: ({ itens }) => (id) => buscarProduto(itens, id),
      administrativoPorId: ({ itens }) => (id) => buscarProduto(itens, id),
    },
    mutations: {
      definirSituacaoCarregamento(estado, { carregando, erro = "" }) {
        estado.carregando = carregando;
        estado.erro = erro;
      },
      definirCategorias(estado, categorias) {
        estado.categorias = categorias;
        estado.categoriasCarregadas = true;
        estado.erroCategorias = "";
      },
      invalidarCategorias(estado) {
        estado.categoriasCarregadas = false;
      },
      definirErroCategorias(estado, erro) {
        estado.erroCategorias = erro;
      },
    },
    actions: {
      carregar({ dispatch }) {
        return dispatch("carregarDadosLoja", undefined, { root: true });
      },
      carregarVitrine({ commit }) {
        if (pendente) return pendente;
        commit("definirSituacaoCarregamento", { carregando: true });
        pendente = catalogo
          .listar({ destaque: true })
          .then(({ itens }) => {
            commit("definirDadosLoja", { produtos: itens }, { root: true });
            commit("definirSituacaoCarregamento", { carregando: false });
          })
          .catch((erro) => {
            commit("definirSituacaoCarregamento", {
              carregando: false,
              erro: erro.message,
            });
          })
          .finally(() => {
            pendente = null;
          });
        return pendente;
      },
      invalidarCategorias({ commit }) {
        categoriasPendentes = null;
        commit("invalidarCategorias");
      },
      carregarCategorias({ state, commit }, forcar) {
        if (categoriasPendentes && !forcar) return categoriasPendentes;
        if (state.categoriasCarregadas && !state.erroCategorias && !forcar)
          return;
        const solicitacao = categorias
          .listar()
          .then((dados) => {
            if (categoriasPendentes === solicitacao)
              commit("definirCategorias", dados);
          })
          .catch((erro) => {
            if (categoriasPendentes === solicitacao)
              commit("definirErroCategorias", erro.message);
          })
          .finally(() => {
            if (categoriasPendentes === solicitacao) categoriasPendentes = null;
          });
        categoriasPendentes = solicitacao;
        return solicitacao;
      },
      listar(contexto, { sinal, ...filtros }) {
        return catalogo.listar(filtros, sinal);
      },
      consultar(contexto, { id, sinal }) {
        return catalogo.consultar(id, sinal);
      },
      async salvar({ commit, dispatch, rootState }, dados) {
        const { dadosLoja, resultado } = await servico.salvar(dados);
        commit("definirDadosLoja", dadosLoja, { root: true });
        if (!rootState.simulacao)
          await dispatch("administracao/carregar", true, { root: true });
        return resultado;
      },
      async remover({ commit, dispatch, rootState }, id) {
        const resposta = await servico.remover(id);
        if (resposta)
          commit("definirDadosLoja", resposta.dadosLoja, { root: true });
        if (!rootState.simulacao)
          await dispatch("administracao/carregar", true, { root: true });
      },
    },
  };
}
