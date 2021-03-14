export function criarModuloFretes(servico) {
  let expiracao;
  return {
    namespaced: true,
    state: () => ({ cotacao: null }),
    mutations: {
      definirCotacao(estado, cotacao) {
        estado.cotacao = cotacao;
      },
    },
    actions: {
      guardarCotacao({ commit, state }, cotacao) {
        clearTimeout(expiracao);
        if (cotacao && cotacao.expiraEm) {
          const restante = Date.parse(cotacao.expiraEm) - Date.now();
          if (restante <= 0) cotacao = null;
          else
            expiracao = setTimeout(() => {
              if (state.cotacao === cotacao) commit("definirCotacao", null);
            }, restante);
        }
        commit("definirCotacao", cotacao);
      },
      cotar(contexto, { sinal, ...dados }) {
        return servico.cotar(dados, sinal);
      },
      selecionar(contexto, { sinal, ...dados }) {
        return servico.selecionar(dados, sinal);
      },
      rastrear(contexto, id) {
        return servico.rastrear(id);
      },
    },
  };
}
