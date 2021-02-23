export function criarModuloUsuarios(usuarios, enderecos) {
  let consulta;
  function listar({ commit, rootState }) {
    const sessao = rootState.autenticacao.sessao;
    if (consulta && consulta.sessao === sessao) return consulta.promessa;
    const atual = { sessao };
    atual.promessa = enderecos
      .listar()
      .then((lista) => {
        if (consulta === atual && rootState.autenticacao.sessao === sessao)
          commit("definirEnderecos", lista);
        return lista;
      })
      .finally(() => {
        if (consulta === atual) consulta = null;
      });
    consulta = atual;
    return atual.promessa;
  }

  async function alterar(contexto, operacao) {
    const sessao = contexto.rootState.autenticacao.sessao;
    const endereco = await operacao();
    if (contexto.rootState.autenticacao.sessao === sessao) {
      consulta = null;
      contexto.commit("fretes/definirCotacao", null, { root: true });
      await listar(contexto);
    }
    return endereco;
  }

  return {
    namespaced: true,
    state: () => ({ perfil: null, enderecos: [] }),
    mutations: {
      definirPerfil(estado, perfil) {
        estado.perfil = perfil;
      },
      definirEnderecos(estado, enderecos) {
        estado.enderecos = enderecos;
      },
      limpar(estado) {
        estado.perfil = null;
        estado.enderecos = [];
      },
    },
    actions: {
      async consultar({ commit, rootState }) {
        const sessao = rootState.autenticacao.sessao;
        const perfil = await usuarios.consultar();
        if (rootState.autenticacao.sessao === sessao)
          commit("definirPerfil", perfil);
        return perfil;
      },
      async atualizar({ commit, rootState }, dados) {
        const sessao = rootState.autenticacao.sessao;
        const perfil = await usuarios.atualizar(dados);
        if (rootState.autenticacao.sessao === sessao) {
          commit("definirPerfil", perfil);
          commit(
            "autenticacao/definirSessao",
            { ...sessao, nome: perfil.nome },
            { root: true },
          );
        }
        return perfil;
      },
      async alterarSenha({ dispatch }, dados) {
        await usuarios.alterarSenha(dados);
        await dispatch(
          "autenticacao/encerrarLocalmente",
          "Senha alterada. Entre com a nova senha.",
          { root: true },
        );
      },
      listarEnderecos: listar,
      cadastrarEndereco: (contexto, dados) =>
        alterar(contexto, () => enderecos.cadastrar(dados)),
      editarEndereco: (contexto, { id, dados }) =>
        alterar(contexto, () => enderecos.editar(id, dados)),
      removerEndereco: (contexto, id) =>
        alterar(contexto, () => enderecos.remover(id)),
      definirEnderecoPrincipal: (contexto, id) =>
        alterar(contexto, () => enderecos.principal(id)),
      consultarCep(contexto, { cep, sinal }) {
        return enderecos.consultarCep(cep, sinal);
      },
    },
  };
}
