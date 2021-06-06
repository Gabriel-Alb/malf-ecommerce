function carregarFormularioProduto() {
  return import(
    '@/modulos/produtos/telas/TelaFormularioProdutoAdministrativo.vue'
  )
}

export default {
  path: '/administracao',
  alias: '/admin',
  component: () =>
    import('@/modulos/administracao/estruturas/EstruturaAdministrativa.vue'),
  meta: { administracao: true },
  children: [
    {
      path: '',
      name: 'visao-geral-administrativa',
      component: () =>
        import(
          '@/modulos/administracao/telas/TelaVisaoGeralAdministrativa.vue'
        ),
      meta: { titulo: 'Visão geral — MALF' },
    },
    {
      path: 'produtos',
      name: 'produtos-administrativos',
      component: () =>
        import('@/modulos/produtos/telas/TelaProdutosAdministrativos.vue'),
      meta: { titulo: 'Produtos cadastrados — MALF' },
    },
    {
      path: 'produtos/adicionar',
      name: 'adicionar-produto',
      component: carregarFormularioProduto,
      meta: { titulo: 'Adicionar produto — MALF' },
    },
    {
      path: 'produtos/:id',
      name: 'detalhes-produto-administrativo',
      component: () =>
        import(
          '@/modulos/produtos/telas/TelaDetalhesProdutoAdministrativo.vue'
        ),
      meta: {
        titulo: 'Detalhes do produto — MALF',
        colecao: 'produtos',
        navegacao: 'produtos-administrativos',
      },
    },
    {
      path: 'produtos/:id/editar',
      name: 'editar-produto',
      component: carregarFormularioProduto,
      meta: {
        titulo: 'Editar produto — MALF',
        colecao: 'produtos',
        navegacao: 'produtos-administrativos',
      },
    },
    {
      path: 'categorias',
      name: 'categorias-administrativas',
      component: () =>
        import('@/modulos/categorias/telas/TelaCategoriasAdministrativas.vue'),
      meta: { titulo: 'Categorias — MALF' },
    },
    {
      path: 'cupons',
      name: 'cupons-administrativos',
      component: () =>
        import('@/modulos/cupons/telas/TelaCuponsAdministrativos.vue'),
      meta: { titulo: 'Cupons — MALF' },
    },
    {
      path: 'pedidos',
      name: 'pedidos-administrativos',
      component: () =>
        import('@/modulos/pedidos/telas/TelaPedidosAdministrativos.vue'),
      meta: { titulo: 'Vendas e pedidos — MALF' },
    },
    {
      path: 'pedidos/:id',
      name: 'detalhes-pedido',
      component: () =>
        import('@/modulos/pedidos/telas/TelaDetalhesPedidoAdministrativo.vue'),
      meta: {
        titulo: 'Detalhes do pedido — MALF',
        colecao: 'pedidos',
        navegacao: 'pedidos-administrativos',
      },
    },
    {
      path: 'expedicao',
      name: 'expedicao-administrativa',
      component: () => import('@/modulos/pedidos/telas/TelaExpedicaoAdministrativa.vue'),
      meta: { titulo: 'Expedição — MALF' },
    },
    {
      path: 'expedicao/:id',
      name: 'detalhes-expedicao',
      component: () => import('@/modulos/pedidos/telas/TelaDetalhesPedidoAdministrativo.vue'),
      meta: {
        titulo: 'Expedição do pedido — MALF',
        colecao: 'pedidos',
        navegacao: 'expedicao-administrativa',
      },
    },
    {
      path: 'pos-venda',
      name: 'pos-venda-administrativo',
      props: { administrativo: true },
      component: () => import('@/modulos/pos-venda/telas/TelaListaPosVenda.vue'),
      meta: { titulo: 'Trocas e devoluções — MALF' },
    },
    {
      path: 'pos-venda/:id',
      name: 'detalhe-pos-venda-administrativo',
      props: ({ params }) => ({ ...params, administrativo: true }),
      component: () => import('@/modulos/pos-venda/telas/TelaDetalhePosVenda.vue'),
      meta: { titulo: 'Solicitação de pós-venda — MALF', navegacao: 'pos-venda-administrativo' },
    },
    {
      path: 'financeiro',
      name: 'financeiro-administrativo',
      component: () =>
        import('@/modulos/pagamentos/telas/TelaFinanceiroAdministrativo.vue'),
      meta: { titulo: 'Financeiro — MALF' },
    },
    {
      path: 'notificacoes',
      name: 'notificacoes-administrativas',
      component: () =>
        import(
          '@/modulos/notificacoes/telas/TelaNotificacoesAdministrativas.vue'
        ),
      meta: { titulo: 'Notificações — MALF' },
    },
  ],
}
