export function criarModuloAutenticacao(servico) {
  let pendente
  let versao = 0

  function limparDadosPrivados(commit) {
    commit('usuarios/limpar', null, { root: true })
    commit('administracao/limpar', null, { root: true })
    commit('pedidos/definirMeusPedidos', [], { root: true })
  }

  return {
    namespaced: true,
    state: () => ({ sessao: null, restaurada: false, erro: '', aviso: '' }),
    getters: {
      administrador: ({ sessao }) =>
        Boolean(sessao && sessao.perfil === 'administrador'),
    },
    mutations: {
      definirSessao(estado, sessao) {
        estado.sessao = sessao
        estado.restaurada = true
        estado.erro = ''
      },
      definirErro(estado, erro) {
        estado.erro = erro
      },
      definirAviso(estado, aviso) {
        estado.aviso = aviso
      },
    },
    actions: {
      restaurar(
        { state: estado, commit, dispatch, rootState },
        forcar = false,
      ) {
        if (pendente) return pendente
        if (estado.restaurada && !forcar) return estado.sessao
        const revisao = versao
        pendente = servico
          .lerSessao()
          .then((sessao) => {
            if (revisao !== versao) return estado.sessao
            const anterior = estado.sessao
            if (
              anterior &&
              (!sessao ||
                anterior.id !== sessao.id ||
                anterior.perfil !== sessao.perfil)
            )
              limparDadosPrivados(commit)
            const mudouConta =
              estado.restaurada &&
              (anterior && anterior.id) !== (sessao && sessao.id) &&
              !rootState.simulacao
            if (mudouConta)
              dispatch('carrinho/limpar', undefined, { root: true })
            commit('definirSessao', sessao)
            if (mudouConta)
              dispatch('carrinho/carregar', undefined, {
                root: true,
              }).catch(() => {})
            return sessao
          })
          .catch((erro) => {
            if (revisao === versao) commit('definirErro', erro.message)
            throw erro
          })
          .finally(() => {
            pendente = null
          })
        return pendente
      },
      obterCredenciaisDemonstracao(contexto, perfil) {
        return servico.obterCredenciaisDemonstracao(perfil)
      },
      async entrar({ commit, dispatch, rootState }, credenciais) {
        const revisao = ++versao
        const sessao = await servico.entrar(credenciais)
        if (revisao !== versao) return null
        limparDadosPrivados(commit)
        if (!rootState.simulacao)
          await dispatch('carrinho/limpar', undefined, { root: true })
        commit('definirSessao', sessao)
        await dispatch('sincronizarCarrinho')
        return sessao
      },
      async sincronizarCarrinho({ commit, dispatch }) {
        commit('definirAviso', '')
        try {
          await dispatch('carrinho/sincronizar', undefined, { root: true })
        } catch (erro) {
          commit(
            'definirAviso',
            erro.message + ' Tente sincronizar o carrinho novamente.',
          )
          await dispatch('carrinho/carregar', undefined, {
            root: true,
          }).catch(() => {})
        }
      },
      async sair({ dispatch }) {
        await servico.sair()
        await dispatch('encerrarLocalmente')
      },
      async encerrarLocalmente({ commit, dispatch, rootState }, aviso = '') {
        ++versao
        limparDadosPrivados(commit)
        commit('definirSessao', null)
        commit('definirAviso', aviso)
        if (rootState.simulacao) return
        await dispatch('carrinho/limpar', undefined, { root: true })
        await dispatch('carrinho/carregar', undefined, {
          root: true,
        }).catch(() => {})
      },
      expirar({ dispatch, state }) {
        if (state.sessao)
          return dispatch(
            'encerrarLocalmente',
            'Sua sessão expirou. Entre novamente para continuar.',
          )
      },
      cadastrar(contexto, dados) {
        return servico.cadastrar(dados)
      },
      recuperar(contexto, dados) {
        return servico.recuperar(dados)
      },
      async redefinir({ dispatch, state, rootState }, dados) {
        await servico.redefinir(dados)
        if (state.sessao && !rootState.simulacao)
          await dispatch('restaurar', true)
      },
      async verificar({ dispatch }, dados) {
        await servico.verificar(dados)
        await dispatch('restaurar', true)
      },
      reenviarVerificacao() {
        return servico.reenviarVerificacao()
      },
      iniciarSocial(contexto, provedor) {
        return servico.iniciarSocial(provedor)
      },
      provedoresSociais() {
        return servico.provedoresSociais ? servico.provedoresSociais() : []
      },
      identidadesSociais() {
        return servico.identidadesSociais()
      },
      vincularSocial(contexto, dados) {
        return servico.vincularSocial(dados)
      },
    },
  }
}
