<template>
  <section>
    <header class="cabecalho-pagina-administrativa">
      <div>
        <h1 class="titulo-pagina">Visão geral</h1>
        <p class="mt-2 text-sm texto-suave">Acompanhe o estoque, as vendas e os envios da MALF.</p>
      </div>
      <router-link :to="{ name: 'adicionar-produto' }" class="botao">Adicionar produto</router-link>
    </header>

    <dl class="grid grid-cols-2 gap-3 m-0 lg:grid-cols-3 xl:gap-4">
      <div v-for="metrica in metricas" :key="metrica.rotulo" class="painel-administrativo p-4 sm:p-5">
        <dt class="text-sm texto-suave">{{ metrica.rotulo }}</dt>
        <dd class="metrica-administrativa ml-0 mt-2 tabular-nums">{{ metrica.valor }}</dd>
        <p v-if="metrica.detalhe" class="mt-2 text-xs texto-suave">{{ metrica.detalhe }}</p>
      </div>
    </dl>

    <div class="grid gap-5 mt-6 xl:grid-cols-5">
      <section class="painel-administrativo min-w-0 xl:col-span-3">
        <header class="cabecalho-painel-administrativo">
          <h2 class="titulo-secao-administrativa">{{ simulacao ? 'Vendas recentes' : 'Pedidos recentes com pagamento aprovado' }}</h2>
          <router-link :to="{ name: 'pedidos-administrativos' }" class="link-administrativo">Ver pedidos</router-link>
        </header>
        <div v-if="vendasRecentes.length" class="overflow-x-auto" tabindex="0" aria-label="Tabela de vendas recentes">
          <table class="tabela-administrativa">
            <thead><tr><th scope="col">Pedido</th><th scope="col">Cliente</th><th scope="col">Data</th><th scope="col">Total</th></tr></thead>
            <tbody>
              <tr v-for="pedido in vendasRecentes" :key="pedido.id">
                <td><router-link :to="{ name: 'detalhes-pedido', params: { id: pedido.id } }" class="link-administrativo font-medium">{{ pedido.numero }}</router-link></td>
                <td>{{ pedido.cliente.nome }}</td><td class="whitespace-nowrap">{{ formatarDataAdministrativa(pedido.criadoEm) }}</td>
                <td class="whitespace-nowrap tabular-nums">{{ formatarPreco(pedido.total) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="estado-vazio-administrativo">Nenhuma venda confirmada.</p>
      </section>

      <section class="painel-administrativo min-w-0 xl:col-span-2">
        <header class="cabecalho-painel-administrativo">
          <h2 class="titulo-secao-administrativa">Notificações recentes</h2>
          <router-link :to="{ name: 'notificacoes-administrativas' }" class="link-administrativo">Ver todas</router-link>
        </header>
        <ul v-if="notificacoesRecentes.length" class="m-0 p-0 list-none">
          <li v-for="item in notificacoesRecentes" :key="item.id" class="linha-lista-administrativa">
            <div class="flex flex-wrap items-baseline justify-between gap-x-2">
              <span class="font-medium text-sm">{{ item.titulo }}</span>
              <time :datetime="item.criadoEm" class="text-xs texto-suave">{{ formatarDataAdministrativa(item.criadoEm) }}</time>
            </div>
            <p class="mt-1 text-sm texto-suave">{{ item.mensagem }}</p>
          </li>
        </ul>
        <p v-else class="estado-vazio-administrativo">Nenhuma notificação.</p>
      </section>
    </div>
  </section>
</template>

<script>
import { mapState } from 'vuex'
import { formatarDataAdministrativa, formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { nivelEstoque, somarEstoque } from '@/modulos/produtos/utilitarios/produtos'

export default {
  name: 'TelaVisaoGeralAdministrativa',
  computed: {
    ...mapState({
      pedidos: (estado) => estado.pedidos.itens,
      produtos: (estado) => estado.produtos.itens,
      notificacoes: (estado) => estado.notificacoes.itens,
      painel: (estado) => estado.administracao.painel,
    }),
    vendas() {
      return this.pedidos.filter((pedido) => pedido.situacaoPagamento === 'aprovado')
    },
    metricas() {
      const indicadores = this.painel && this.painel.indicadores
      if (indicadores) return [
        { rotulo: 'Produtos cadastrados', valor: indicadores.produtos },
        { rotulo: 'Unidades em estoque', valor: indicadores.unidadesEstoque },
        { rotulo: 'Estoque baixo ou esgotado', valor: indicadores.estoqueBaixoOuEsgotado },
        indicadores.unidadesComReservaConfirmada === undefined
          ? { rotulo: 'Unidades vendidas', valor: indicadores.unidadesVendidas }
          : { rotulo: 'Unidades com reserva confirmada', valor: indicadores.unidadesComReservaConfirmada },
        ...this.metricasFinanceiras(indicadores),
        ...(!this.simulacao && indicadores.pagamentosDivergentes !== undefined ? [
          { rotulo: 'Pagamentos com divergência', valor: indicadores.pagamentosDivergentes },
          { rotulo: 'Cobranças com estorno', valor: indicadores.cobrancasEstornadas === undefined ? indicadores.pagamentosEstornados : indicadores.cobrancasEstornadas },
          { rotulo: 'Cobranças contestadas', valor: indicadores.cobrancasContestadas === undefined ? indicadores.pagamentosContestados : indicadores.cobrancasContestadas },
        ] : []),
        { rotulo: 'Pedidos pendentes de envio', valor: indicadores.pedidosPendentesEnvio },
      ]
      const estoque = this.produtos.map(nivelEstoque)
      const comEstoqueBaixo = estoque.filter((nivel) => nivel === 'baixo').length
      const esgotados = estoque.filter((nivel) => nivel === 'esgotado').length
      const unidades = this.vendas.flatMap((pedido) => pedido.itens).reduce((soma, item) => soma + item.quantidade, 0)
      return [
        { rotulo: 'Produtos cadastrados', valor: this.produtos.length },
        { rotulo: 'Unidades em estoque', valor: this.produtos.reduce((soma, produto) => soma + somarEstoque(produto), 0) },
        { rotulo: 'Estoque baixo ou esgotado', valor: comEstoqueBaixo + esgotados, detalhe: comEstoqueBaixo + ' com estoque baixo · ' + esgotados + ' esgotados' },
        { rotulo: 'Unidades vendidas', valor: unidades },
        { rotulo: 'Receita total', valor: formatarPreco(this.vendas.reduce((soma, pedido) => soma + pedido.total, 0)) },
        { rotulo: 'Pedidos pendentes de envio', valor: this.pedidos.filter((pedido) => pedido.situacao === 'aguardando-envio').length },
      ]
    },
    vendasRecentes() { return this.painel ? this.painel.vendasRecentes : this.vendas.slice(0, 5) },
    notificacoesRecentes() { return this.painel ? this.painel.notificacoesRecentes : this.notificacoes.slice(0, 4) },
  },
  methods: {
    formatarPreco, formatarDataAdministrativa,
    metricasFinanceiras(indicadores) {
      if (this.simulacao || indicadores.valorBrutoConfirmadoCentavos === undefined) {
        return [{ rotulo: this.simulacao ? 'Receita total' : 'Valor em pagamentos aprovados', valor: formatarPreco(indicadores.receita) }]
      }
      return [
        { rotulo: 'Valor bruto confirmado', valor: formatarPreco(indicadores.valorBrutoConfirmadoCentavos / 100) },
        { rotulo: 'Valor estornado', valor: formatarPreco(indicadores.valorEstornadoCentavos / 100) },
        { rotulo: 'Valor em contestação', valor: formatarPreco(indicadores.valorContestadoCentavos / 100) },
        { rotulo: 'Saldo confirmado', valor: formatarPreco(indicadores.saldoConfirmadoCentavos / 100),
          detalhe: 'Após estornos e contestações, antes das taxas do Mercado Pago.' },
        { rotulo: 'Pedidos em revisão financeira', valor: indicadores.pedidosEmExcecaoFinanceira },
      ]
    },
  },
}
</script>

<style scoped>
.metrica-administrativa { font-size: clamp(20px, 2.7vw, 34px); line-height: 1.2; font-weight: 600; letter-spacing: -0.035em; }
</style>
