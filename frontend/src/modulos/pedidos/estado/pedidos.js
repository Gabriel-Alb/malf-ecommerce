import { buscarPedido } from "../utilitarios/pedidos";

export function criarModuloPedidos(servico) {
  return {
    namespaced: true,
    state: () => ({ itens: [], meus: [] }),
    getters: {
      porId: ({ itens }) => (id) => buscarPedido(itens, id),
      quantidadeVendida: ({ itens }) => {
        const porProduto = Object.create(null);
        for (const pedido of itens) {
          if (pedido.situacaoPagamento !== "aprovado") continue;
          for (const { produtoId, quantidade } of pedido.itens) {
            porProduto[produtoId] = (porProduto[produtoId] || 0) + quantidade;
          }
        }
        return (id) => porProduto[id] || 0;
      },
    },
    mutations: {
      definirMeusPedidos(estado, pedidos) {
        estado.meus = pedidos;
      },
    },
    actions: {
      consultarMeu(contexto, id) {
        return servico.consultarMeu(id);
      },
      cancelarMeu(contexto, id) {
        return servico.cancelarMeu(id);
      },
      async listarMeus({ commit, rootState }, pagina = 1) {
        const sessao = rootState.autenticacao.sessao;
        const pedidos = await servico.listarMeus(pagina);
        if (rootState.autenticacao.sessao === sessao)
          commit(
            "definirMeusPedidos",
            Array.isArray(pedidos) ? pedidos : pedidos.itens,
          );
        return pedidos;
      },
      async registrarPedido({ commit, rootState }, dados) {
        const sessao = rootState.autenticacao.sessao;
        const { dadosLoja, resultado } = await servico.registrarPedido(dados);
        if (rootState.autenticacao.sessao === sessao || rootState.simulacao) {
          commit("definirDadosLoja", dadosLoja, { root: true });
          commit("fretes/definirCotacao", null, { root: true });
          commit("carrinho/definirCupom", null, { root: true });
        }
        return resultado;
      },
      async atualizar({ commit, dispatch, rootState }, dados) {
        const { dadosLoja, resultado } = await servico.atualizar(dados);
        commit("definirDadosLoja", dadosLoja, { root: true });
        if (!rootState.simulacao)
          await dispatch("administracao/carregar", true, { root: true });
        return resultado;
      },
    },
  };
}
