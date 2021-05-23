import TelaInicio from '@/modulos/inicio/telas/TelaInicio.vue'

const carregarFormularioConta = () =>
  import('@/modulos/autenticacao/telas/TelaOperacaoConta.vue')

const carregarListaPosVenda = () =>
  import('@/modulos/pos-venda/telas/TelaListaPosVenda.vue')

export default [
  {
    path: '/cadastro',
    name: 'cadastro',
    component: carregarFormularioConta,
    meta: { titulo: 'Criar conta — MALF' },
  },
  {
    path: '/recuperar-senha',
    name: 'recuperar-senha',
    component: carregarFormularioConta,
    meta: { titulo: 'Recuperar senha — MALF' },
  },
  {
    path: '/redefinir-senha',
    name: 'redefinir-senha',
    component: carregarFormularioConta,
    meta: { titulo: 'Redefinir senha — MALF' },
  },
  {
    path: '/verificar-email',
    name: 'verificar-email',
    component: carregarFormularioConta,
    meta: { titulo: 'Verificar e-mail — MALF' },
  },
  {
    path: '/autenticacao/retorno',
    name: 'retorno-social',
    meta: { titulo: 'Autenticação — MALF' },
    component: () =>
      import('@/modulos/autenticacao/telas/TelaRetornoSocial.vue'),
  },
  {
    path: '/conta',
    name: 'conta',
    meta: { sessao: true, titulo: 'Minha conta — MALF' },
    component: () => import('@/modulos/usuarios/telas/TelaConta.vue'),
  },
  {
    path: '/conta/pedidos/:id',
    name: 'meu-pedido',
    meta: { sessao: true, titulo: 'Pedido — MALF' },
    component: () => import('@/modulos/pedidos/telas/TelaMeuPedido.vue'),
  },
  {
    path: '/conta/pedidos/:id/troca-devolucao',
    name: 'nova-solicitacao-pos-venda',
    props: true,
    meta: { sessao: true, titulo: 'Solicitar troca ou devolução — MALF' },
    component: () => import('@/modulos/pos-venda/telas/TelaSolicitarPosVenda.vue'),
  },
  {
    path: '/conta/pos-venda',
    name: 'meu-pos-venda',
    meta: { sessao: true, titulo: 'Trocas e devoluções — MALF' },
    component: carregarListaPosVenda,
  },
  {
    path: '/conta/pos-venda/pedidos',
    name: 'pedidos-elegiveis-pos-venda',
    props: { elegiveis: true },
    meta: { sessao: true, titulo: 'Pedidos elegíveis — MALF' },
    component: carregarListaPosVenda,
  },
  {
    path: '/conta/pos-venda/:id',
    name: 'minha-solicitacao-pos-venda',
    props: true,
    meta: { sessao: true, titulo: 'Solicitação de pós-venda — MALF' },
    component: () => import('@/modulos/pos-venda/telas/TelaDetalhePosVenda.vue'),
  },
  {
    path: '/',
    name: 'inicio',
    component: TelaInicio,
    meta: { titulo: 'MALF' },
  },
  {
    path: '/produtos',
    name: 'produtos',
    component: () => import('@/modulos/produtos/telas/TelaProdutos.vue'),
    meta: { titulo: 'Produtos — MALF' },
  },
  {
    path: '/produtos/:id',
    name: 'produto',
    component: () => import('@/modulos/produtos/telas/TelaDetalhesProduto.vue'),
    meta: { titulo: 'Produto indisponível — MALF' },
  },
  {
    path: '/carrinho',
    name: 'carrinho',
    component: () => import('@/modulos/carrinho/telas/TelaCarrinho.vue'),
    meta: { titulo: 'Carrinho — MALF' },
  },
  {
    path: '/finalizar-compra',
    alias: '/checkout',
    name: 'finalizacao',
    component: () =>
      import('@/modulos/finalizacao/telas/TelaFinalizacaoCompra.vue'),
    meta: { sessaoApi: true, titulo: 'Checkout — MALF' },
  },
  {
    path: '/entrar',
    alias: '/login',
    name: 'entrar',
    component: () => import('@/modulos/autenticacao/telas/TelaEntrar.vue'),
    meta: { titulo: 'Entrar — MALF' },
  },
]
