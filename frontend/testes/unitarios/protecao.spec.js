import Vue from 'vue'
import VueRouter from 'vue-router'
import rotaAdministrativa from '@/nucleo/roteador/rotas/administracao'
import {
  criarProtecaoAutenticacao,
  rotaExigeAdministracao,
  destinoAposEntrar,
} from '@/nucleo/roteador/protecao'

Vue.use(VueRouter)

let roteador
let estadoGlobal

beforeEach(() => {
  roteador = new VueRouter({
    mode: 'abstract',
    routes: [rotaAdministrativa, { path: '/entrar', name: 'entrar' }],
  })
  estadoGlobal = {
    state: { autenticacao: { sessao: null } },
    dispatch: jest.fn().mockResolvedValue(null),
  }
})

function executarProtecao(caminho) {
  const prosseguir = jest.fn()
  return criarProtecaoAutenticacao(roteador, estadoGlobal)(
    roteador.resolve(caminho).route,
    null,
    prosseguir,
  ).then(() => prosseguir.mock.calls[0])
}

function definirSessao(perfil) {
  const sessao = { perfil }
  estadoGlobal.state.autenticacao.sessao = sessao
  return sessao
}

test.each([
  '/administracao',
  '/administracao/produtos',
  '/administracao/produtos/adicionar',
  '/administracao/produtos/1',
  '/administracao/produtos/1/editar',
  '/administracao/pedidos',
  '/administracao/pedidos/1003?origem=lista#pedido',
  '/administracao/notificacoes',
  '/administracao/pos-venda',
  '/administracao/pos-venda/13',
  '/admin/pedidos/1003?origem=lista#pedido',
])(
  'redireciona visitantes para a tela de entrada com o endereço completo: %s',
  async (caminho) => {
    expect(rotaExigeAdministracao(roteador.resolve(caminho).route)).toBe(true)
    expect(await executarProtecao(caminho)).toEqual([
      { name: 'entrar', query: { destino: caminho }, replace: true },
    ])
  },
)

test('redireciona clientes ao início e permite que a administração acesse a rota protegida', async () => {
  definirSessao('cliente')
  expect(await executarProtecao('/administracao/pedidos/1003')).toEqual([
    { name: 'inicio', replace: true },
  ])
  definirSessao('administrador')
  expect(await executarProtecao('/administracao/pedidos/1003')).toEqual([])
})

test('aceita somente rotas administrativas conhecidas como destino após a autenticação', () => {
  const destino = '/administracao/pedidos/1003?origem=lista#pedido'
  const sessao = definirSessao('administrador')
  expect(destinoAposEntrar(roteador, sessao, destino)).toBe(destino)
  const destinoLegado = '/admin/pedidos/1003?origem=lista#pedido'
  expect(destinoAposEntrar(roteador, sessao, destinoLegado)).toBe(
    destinoLegado,
  )
  for (const destino of [
    '//example.com/admin',
    '/administracao/inexistente',
    '/admin-falso',
    ['/administracao'],
  ]) {
    expect(destinoAposEntrar(roteador, sessao, destino)).toEqual({
      name: 'visao-geral-administrativa',
    })
  }
  expect(
    destinoAposEntrar(roteador, definirSessao('cliente'), destino),
  ).toEqual({ name: 'inicio' })
})

test('redireciona visitantes autenticados para o início correspondente ao perfil', async () => {
  definirSessao('cliente')
  expect(await executarProtecao('/entrar')).toEqual([
    { name: 'inicio', replace: true },
  ])
  definirSessao('administrador')
  expect(await executarProtecao('/entrar')).toEqual([
    { name: 'visao-geral-administrativa', replace: true },
  ])
})

test('interrompe a navegação quando não consegue restaurar a sessão', async () => {
  const erro = new Error('Sessão indisponível.')
  estadoGlobal.dispatch.mockRejectedValueOnce(erro)
  expect(await executarProtecao('/administracao')).toEqual([erro])
})
