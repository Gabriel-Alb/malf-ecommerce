<template>
  <section>
    <header class="cabecalho-pagina-administrativa">
      <div>
        <h1 class="titulo-pagina">Vendas e pedidos</h1>
        <p v-if="quantidadePedidosPendentes !== null" class="mt-2 text-sm texto-suave">{{ quantidadePedidosPendentes }}
          {{ quantidadePedidosPendentes === 1 ? 'pedido pendente' : 'pedidos pendentes' }} de postagem.</p>
        <p v-if="pedidosAguardandoPagamento !== null" class="mt-1 text-sm texto-suave">{{ pedidosAguardandoPagamento }}
          aguardando pagamento.</p>
      </div>
    </header>
    <div class="painel-administrativo">
      <div class="grid gap-3 p-4 md:grid-cols-3">
        <label>
          <span class="rotulo-administrativo">Buscar pedido</span>
          <input v-model.trim="busca" type="search" class="campo-formulario w-full"
            placeholder="Número, cliente ou e-mail" />
        </label>
        <label>
          <span class="rotulo-administrativo">Status do pedido</span>
          <select v-model="situacao" class="campo-formulario w-full">
            <option value="">Todos os status</option>
            <option v-for="opcao in situacoesPedido" :key="opcao.id" :value="opcao.id">{{ opcao.rotulo }}</option>
          </select>
        </label>
        <label>
          <span class="rotulo-administrativo">Pagamento</span>
          <select v-model="pagamento" class="campo-formulario w-full">
            <option value="">Todos os pagamentos</option>
            <option v-for="opcao in situacoesPagamento" :key="opcao.id" :value="opcao.id">{{ opcao.rotulo }}</option>
          </select>
        </label>
        <label v-if="!simulacao">
          <span class="rotulo-administrativo">Divergência financeira</span>
          <select v-model="divergencia" class="campo-formulario w-full">
            <option value="">Todos os registros</option>
            <option value="sim">Com divergência</option>
          </select>
        </label>
        <label v-if="!simulacao">
          <span class="rotulo-administrativo">Data inicial</span>
          <input v-model="inicio" type="date" class="campo-formulario w-full" />
        </label>
        <label v-if="!simulacao">
          <span class="rotulo-administrativo">Data final</span>
          <input v-model="fim" type="date" class="campo-formulario w-full" />
        </label>
      </div>
      <div v-if="itensDaPagina.length" class="overflow-x-auto" tabindex="0" aria-label="Tabela de pedidos">
        <table class="tabela-administrativa tabela-pedidos">
          <thead>
            <tr>
              <th scope="col">Pedido</th>
              <th scope="col">Data</th>
              <th scope="col">Cliente</th>
              <th scope="col">Total</th>
              <th scope="col">Pagamento</th>
              <th scope="col">Status</th>
              <th scope="col">Ações</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pedido in itensDaPagina" :key="pedido.id">
              <td class="font-medium whitespace-nowrap">{{ pedido.numero }}</td>
              <td class="whitespace-nowrap">{{ formatarDataAdministrativa(pedido.criadoEm) }}</td>
              <td>{{ pedido.cliente.nome }}</td>
              <td class="whitespace-nowrap tabular-nums">{{ formatarPreco(pedido.total) }}</td>
              <td>
                <IndicadorSituacao :situacao="pedido.situacaoPagamento" pagamento />
                <p v-if="pedido.divergenciaFinanceira" class="mt-1 text-xs">Com divergência</p>
              </td>
              <td>
                <IndicadorSituacao :situacao="pedido.situacao" />
              </td>
              <td>
                <router-link :to="{ name: 'detalhes-pedido', params: { id: pedido.id } }"
                  class="link-administrativo">Visualizar</router-link>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="!carregandoColecao && !erroColecao" class="estado-vazio-administrativo">Nenhum pedido encontrado.
      </p>
      <PaginacaoAdministrativa :pagina="pagina" :ultima-pagina="ultimaPagina" :carregando="carregandoColecao"
        :erro="erroColecao" @navegar="irParaPagina" @recarregar="carregarColecao()" />
    </div>
  </section>
</template>

<script>
import PaginacaoAdministrativa from '@/modulos/administracao/componentes/PaginacaoAdministrativa.vue'
import { criarColecaoAdministrativa } from '@/modulos/administracao/utilitarios/colecao-administrativa'
import { mapState } from 'vuex'
import IndicadorSituacao from '../componentes/IndicadorSituacao.vue'
import { formatarDataAdministrativa, formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { SITUACOES_PEDIDO, SITUACOES_PAGAMENTO } from '../utilitarios/pedidos'

export default {
  name: 'TelaPedidosAdministrativos',
  mixins: [criarColecaoAdministrativa('pedidos')],
  components: { PaginacaoAdministrativa, IndicadorSituacao },
  data() { return { situacoesPedido: SITUACOES_PEDIDO, situacoesPagamento: SITUACOES_PAGAMENTO, busca: '', situacao: '', pagamento: '', inicio: '', fim: '', divergencia: '' } },
  computed: {
    ...mapState({ todosPedidos: (estado) => estado.pedidos.itens }),
    quantidadePedidosPendentes() {
      const painel = this.$store.state.administracao.painel
      if (!this.simulacao) return painel ? painel.indicadores.pedidosPendentesEnvio : null
      return this.todosPedidos.filter((pedido) => pedido.situacao === 'aguardando-envio').length
    },
    pedidosAguardandoPagamento() {
      const painel = this.$store.state.administracao.painel
      return !this.simulacao && painel ? painel.indicadores.pedidosAguardandoPagamento : null
    },
    filtrosColecao() {
      const { busca, situacao, pagamento, inicio, fim, divergencia } = this
      return { busca, situacao, pagamento, inicio, fim, divergencia }
    },
    itensDemonstracao() {
      const consulta = this.busca.toLocaleLowerCase('pt-BR')
      return this.todosPedidos.filter((pedido) =>
        (!this.situacao || pedido.situacao === this.situacao) &&
        (!this.pagamento || pedido.situacaoPagamento === this.pagamento) &&
        (!consulta || [pedido.numero, pedido.cliente.nome, pedido.cliente.email].some((valor) =>
          String(valor).toLocaleLowerCase('pt-BR').includes(consulta))))
    },
  },
  methods: { formatarPreco, formatarDataAdministrativa },
}
</script>

<style scoped>
.tabela-pedidos {
  min-width: 790px;
}
</style>
