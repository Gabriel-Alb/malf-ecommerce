export function rotaExigeAdministracao(rota) {
  return rota.matched.some((registro) => registro.meta.administracao)
}

function rotaExigeSessao(rota, simulacao) {
  return (
    rotaExigeAdministracao(rota) ||
    rota.matched.some(
      (registro) =>
        registro.meta.sessao || (!simulacao && registro.meta.sessaoApi),
    )
  )
}

export function destinoAposEntrar(roteador, sessao, destino) {
  if (
    sessao &&
    typeof destino === 'string' &&
    /^\/(conta|carrinho|finalizar-compra|checkout)(?:[/?#]|$)/.test(destino) &&
    [
      'conta', 'carrinho', 'finalizacao', 'meu-pedido', 'meu-pos-venda',
      'pedidos-elegiveis-pos-venda', 'minha-solicitacao-pos-venda', 'nova-solicitacao-pos-venda',
    ].includes(
      roteador.resolve(destino).route.name,
    )
  )
    return destino
  if (!sessao || sessao.perfil !== 'administrador') return { name: 'inicio' }
  if (
    typeof destino === 'string' &&
    /^\/(administracao|admin)(?:[/?#]|$)/.test(destino) &&
    rotaExigeAdministracao(roteador.resolve(destino).route)
  )
    return destino
  return { name: 'visao-geral-administrativa' }
}

export function criarProtecaoAutenticacao(roteador, estadoGlobal) {
  return async (destino, origem, prosseguir) => {
    const administracao = rotaExigeAdministracao(destino)
    const privada = rotaExigeSessao(destino, estadoGlobal.state.simulacao)
    if (!privada && destino.name !== 'entrar') return prosseguir()

    try {
      await estadoGlobal.dispatch('autenticacao/restaurar')
    } catch (erro) {
      if (destino.name === 'entrar') return prosseguir()
      if (erro.estadoHttp !== undefined)
        return prosseguir({
          name: 'entrar',
          query: { destino: destino.fullPath },
          replace: true,
        })
      return prosseguir(erro)
    }
    const { sessao } = estadoGlobal.state.autenticacao
    if (privada && !sessao)
      return prosseguir({
        name: 'entrar',
        query: { destino: destino.fullPath },
        replace: true,
      })
    if (administracao && sessao.perfil !== 'administrador')
      return prosseguir({ name: 'inicio', replace: true })
    if (destino.name === 'entrar' && sessao) {
      const retorno = destinoAposEntrar(
        roteador,
        sessao,
        destino.query.destino,
      )
      return prosseguir(
        typeof retorno === 'string' ? retorno : { ...retorno, replace: true },
      )
    }
    prosseguir()
  }
}

export function observarSessaoAdministrativa(roteador, estadoGlobal) {
  estadoGlobal.watch(
    (estado) => estado.autenticacao.sessao,
    (sessao) => {
      if (
        !sessao &&
        !rotaExigeAdministracao(roteador.currentRoute) &&
        rotaExigeSessao(roteador.currentRoute, estadoGlobal.state.simulacao)
      ) {
        roteador.replace(
          {
            name: 'entrar',
            query: { destino: roteador.currentRoute.fullPath },
          },
          () => {},
        )
      }
    },
  )
  estadoGlobal.watch(
    (estado, getters) => getters['autenticacao/administrador'],
    (administrador) => {
      if (!administrador && rotaExigeAdministracao(roteador.currentRoute)) {
        roteador.replace(
          estadoGlobal.state.autenticacao.sessao
            ? { name: 'inicio' }
            : { name: 'entrar' },
          () => {},
        )
      }
    },
  )
}
