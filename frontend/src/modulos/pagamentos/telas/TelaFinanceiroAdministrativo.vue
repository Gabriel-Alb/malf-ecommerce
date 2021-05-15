<template>
  <section>
    <header class="cabecalho-pagina-administrativa">
      <h1 class="titulo-pagina">Financeiro</h1>
    </header>
    <p v-if="simulacao" class="estado-vazio-administrativo painel-administrativo">
      A área financeira está disponível na integração com a API.
    </p>
    <template v-else>
      <div class="painel-administrativo grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          <span class="rotulo-administrativo">Data inicial</span>
          <input v-model="inicio" type="date" class="campo-formulario w-full" />
        </label>
        <label>
          <span class="rotulo-administrativo">Data final</span>
          <input v-model="fim" type="date" :min="inicio || null" class="campo-formulario w-full" />
        </label>
        <label>
          <span class="rotulo-administrativo">Situação do pagamento</span>
          <select v-model="pagamento" class="campo-formulario w-full">
            <option value="">Todas as situações</option>
            <option v-for="opcao in situacoes" :key="opcao.id" :value="opcao.id">{{ opcao.rotulo }}</option>
          </select>
        </label>
        <label>
          <span class="rotulo-administrativo">Fila financeira</span>
          <select v-model="fila" class="campo-formulario w-full">
            <option value="">Todos os pagamentos</option>
            <option value="conciliacao">Pendências de conciliação</option>
            <option value="estorno">Solicitações de estorno em aberto</option>
          </select>
        </label>
      </div>

      <section v-if="resumo" class="painel-administrativo mt-4 p-4" aria-labelledby="resumo-financeiro">
        <h2 id="resumo-financeiro" class="font-medium">Resumo dos pagamentos principais</h2>
        <p class="mt-1 text-sm texto-suave">
          Período pela data de criação. Valores das cobranças aprovadas e estornadas.
        </p>
        <dl class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div><dt>Bruto</dt><dd class="font-medium">{{ formatarCentavos(resumo.brutoCentavos) }}</dd></div>
          <div>
            <dt>Taxas informadas</dt>
            <dd class="font-medium">{{ formatarCentavos(resumo.taxasCentavos) }}</dd>
            <dd class="texto-suave">{{ resumo.comTaxas }} de {{ resumo.recebidos }} cobranças</dd>
          </div>
          <div>
            <dt>Líquido informado</dt>
            <dd class="font-medium">{{ formatarCentavos(resumo.liquidoCentavos) }}</dd>
            <dd class="texto-suave">{{ resumo.comLiquido }} de {{ resumo.recebidos }} cobranças</dd>
          </div>
          <div>
            <dt>Estornos informados</dt>
            <dd class="font-medium">{{ formatarCentavos(resumo.reembolsadoCentavos) }}</dd>
            <dd class="texto-suave">{{ resumo.comReembolso }} de {{ resumo.recebidos }} cobranças</dd>
          </div>
          <div><dt>Pendências de conciliação</dt><dd class="font-medium">{{ resumo.pendencias }}</dd></div>
          <div><dt>Pedidos com estorno solicitado</dt><dd class="font-medium">{{ resumo.pedidosComEstornoPendente }}</dd></div>
        </dl>
      </section>

      <section class="painel-administrativo mt-4" aria-labelledby="lista-financeira">
        <h2 id="lista-financeira" class="p-4 font-medium">Pagamentos</h2>
        <div v-if="itensDaPagina.length" class="overflow-x-auto" tabindex="0" aria-label="Tabela de pagamentos">
          <table class="tabela-administrativa tabela-financeira">
            <thead>
              <tr>
                <th scope="col">Pedido</th>
                <th scope="col">Data</th>
                <th scope="col">Valor da cobrança</th>
                <th scope="col">Situação</th>
                <th scope="col">Conciliação</th>
                <th scope="col">Estorno</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in itensDaPagina" :key="item.id">
                <td>
                  <router-link :to="{ name: 'detalhes-pedido', params: { id: item.pedidoId } }"
                    class="link-administrativo" :aria-label="'Detalhar pagamento do pedido ' + item.pedido.numero">
                    {{ item.pedido.numero }}
                  </router-link>
                </td>
                <td class="whitespace-nowrap">{{ formatarDataAdministrativa(item.criadoEm) }}</td>
                <td class="whitespace-nowrap tabular-nums">{{ formatarCentavos(item.valorCentavos) }}</td>
                <td><IndicadorSituacao :situacao="item.situacao" pagamento /></td>
                <td>
                  <span v-if="item.divergencia">Com divergência</span>
                  <span v-else-if="!item.conciliadoEm">Aguardando conferência</span>
                  <span v-else-if="!item.pagamentoExterno">Sem cobrança localizada</span>
                  <span v-else>Conferido em {{ formatarDataAdministrativa(item.conciliadoEm) }}</span>
                </td>
                <td>{{ item.estornoPendente ? 'Em aberto' : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else-if="!carregandoColecao && !erroColecao" class="estado-vazio-administrativo">
          Nenhum pagamento encontrado.
        </p>
        <PaginacaoAdministrativa :pagina="pagina" :ultima-pagina="ultimaPagina" :carregando="carregandoColecao"
          :erro="erroColecao" @navegar="irParaPagina" @recarregar="carregarColecao()" />
      </section>
    </template>
  </section>
</template>

<script>
import PaginacaoAdministrativa from '@/modulos/administracao/componentes/PaginacaoAdministrativa.vue'
import { criarColecaoAdministrativa } from '@/modulos/administracao/utilitarios/colecao-administrativa'
import IndicadorSituacao from '@/modulos/pedidos/componentes/IndicadorSituacao.vue'
import { SITUACOES_PAGAMENTO } from '@/modulos/pedidos/utilitarios/pedidos'
import { formatarDataAdministrativa } from '@/compartilhado/utilitarios/formatacao'
import { formatarCentavos } from '../utilitarios/financeiro'

export default {
  name: 'TelaFinanceiroAdministrativo',
  mixins: [criarColecaoAdministrativa('financeiro')],
  components: { PaginacaoAdministrativa, IndicadorSituacao },
  data: () => ({ inicio: '', fim: '', pagamento: '', fila: '', situacoes: SITUACOES_PAGAMENTO }),
  computed: {
    filtrosColecao() {
      const { inicio, fim, pagamento, fila } = this
      return { inicio, fim, pagamento, fila }
    },
    resumo() { return this.respostaColecao && this.respostaColecao.resumo },
    itensDemonstracao() { return [] },
  },
  methods: { formatarDataAdministrativa, formatarCentavos },
}
</script>

<style scoped>
.tabela-financeira {
  min-width: 700px;
}
</style>
