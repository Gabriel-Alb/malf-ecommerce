<template>
  <div class="mt-3 text-sm">
    <dl class="grid gap-2">
      <div v-if="dados.forma">
        <dt class="font-medium">Forma</dt>
        <dd>{{ formas[dados.forma] || dados.forma }}</dd>
      </div>
      <div>
        <dt class="font-medium">Valor da cobrança</dt>
        <dd>{{ formatarCentavos(dados.valorCentavos) }}</dd>
      </div>
      <div v-if="dados.pagamentoExterno">
        <dt class="font-medium">ID Mercado Pago</dt>
        <dd class="break-all">{{ dados.pagamentoExterno }}</dd>
      </div>
      <div v-if="dados.aprovadoEm">
        <dt class="font-medium">Aprovação</dt>
        <dd>{{ formatarDataAdministrativa(dados.aprovadoEm, true) }}</dd>
      </div>
      <div v-if="dados.motivo && dados.situacao !== 'aprovado'">
        <dt class="font-medium">Detalhe do fornecedor</dt>
        <dd>{{ dados.motivo }}</dd>
      </div>
      <div v-if="dados.provedor">
        <dt class="font-medium">Última conferência</dt>
        <dd>{{ dados.conciliadoEm ? formatarDataAdministrativa(dados.conciliadoEm, true) : 'Aguardando conferência' }}</dd>
      </div>
      <div v-if="dados.divergencia">
        <dt class="font-medium">Divergência financeira</dt>
        <dd>{{ rotulo(dados.divergencia) }}</dd>
      </div>
    </dl>

    <button v-if="dados.podeSolicitarEstorno && dados.provedor" type="button" class="botao botao--contorno mt-3"
      :disabled="ocupado" @click="reconciliar">
      {{ operacao === 'conciliacao' ? 'Consultando…' : 'Conferir no Mercado Pago' }}
    </button>

    <details v-if="dados.composicaoPedido" class="mt-4">
      <summary class="cursor-pointer font-medium">Composição do valor</summary>
      <div class="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <h4 class="font-medium">Pedido MALF</h4>
          <dl>
            <div v-for="campo in camposPedido" :key="campo.id" class="flex justify-between gap-2">
              <dt>{{ campo.rotulo }}</dt>
              <dd>{{ formatarCentavos(dados.composicaoPedido[campo.id]) }}</dd>
            </div>
          </dl>
        </div>
        <div v-if="dados.provedor">
          <h4 class="font-medium">Mercado Pago{{ dados.ambiente ? ' · ' + dados.ambiente : '' }}</h4>
          <dl>
            <div v-for="campo in camposProvedor" :key="campo.id" class="flex justify-between gap-2">
              <dt>{{ campo.rotulo }}</dt>
              <dd>{{ formatarCentavos(dados.composicaoProvedor && dados.composicaoProvedor[campo.id]) }}</dd>
            </div>
          </dl>
        </div>
      </div>
    </details>

    <details v-if="tentativas.length" class="mt-4">
      <summary class="cursor-pointer font-medium">Transações no Mercado Pago</summary>
      <ul class="mt-2 space-y-2">
        <li v-for="item in tentativas" :key="item.id" class="break-words">
          <p class="font-medium">{{ item.dados.id }} · {{ rotulo(item.dados.situacao || 'em conferência') }}</p>
          <p v-if="item.dados.divergencia">{{ rotulo(item.dados.divergencia) }}</p>
          <dl v-if="item.tipo === 'confirmacao' && item.dados.composicao" class="mt-1 grid gap-x-4 sm:grid-cols-2">
            <div v-for="campo in camposProvedor" :key="campo.id" class="flex justify-between gap-2">
              <dt>{{ campo.rotulo }}</dt>
              <dd>{{ formatarCentavos(campo.id === 'reembolsadoCentavos' ? item.dados.reembolsado : item.dados.composicao[campo.id]) }}</dd>
            </div>
          </dl>
          <p v-else-if="item.dados.valor != null">
            Valor observado · {{ item.dados.moeda === 'brl' ? formatarCentavos(item.dados.valor) : item.dados.valor + ' centavos' }}
          </p>
        </li>
      </ul>
    </details>

    <div v-if="solicitacoes.length" class="mt-4">
      <h3 class="font-medium">Solicitações de estorno</h3>
      <ul class="mt-1 space-y-2">
        <li v-for="item in solicitacoes" :key="item.id" class="break-words">
          {{ item.pagamentoExterno }} · {{ situacoesEstorno[item.situacao] }} · {{ formatarDataAdministrativa(item.criadoEm, true) }}
          <span v-if="item.usuarioId"> · Usuário #{{ item.usuarioId }}</span>
          <span v-if="item.valorCentavos != null"> · {{ formatarCentavos(item.valorCentavos) }}</span>
          <span v-if="item.reembolsoExternoId"> · Reembolso #{{ item.reembolsoExternoId }}</span>
          <router-link v-if="item.solicitacaoId" class="link-textual ml-2"
            :to="{ name: 'detalhe-pos-venda-administrativo', params: { id: item.solicitacaoId } }">
            Pós-venda #{{ item.solicitacaoId }}
          </router-link>
        </li>
      </ul>
    </div>

    <details v-if="dados.eventos.length" class="mt-4">
      <summary class="cursor-pointer font-medium">Histórico financeiro recente</summary>
      <ul class="mt-1 space-y-2">
        <li v-for="evento in dados.eventos" :key="evento.id" class="break-words">
          {{ formatarDataAdministrativa(evento.criadoEm, true) }} · {{ tipos[evento.tipo] || evento.tipo }}
          <span v-if="evento.dados.situacao"> · {{ rotulo(evento.dados.situacao) }}</span>
          <span v-if="evento.tipo === 'confirmacao' && evento.dados.reembolsado > 0">
            · Estorno acumulado {{ formatarCentavos(evento.dados.reembolsado) }}
          </span>
          <span v-if="evento.dados.id"> · {{ evento.dados.id }}</span>
          <span v-if="evento.dados.divergencia"> · {{ rotulo(evento.dados.divergencia) }}</span>
          <span v-if="evento.dados.usuarioId"> · Usuário #{{ evento.dados.usuarioId }}</span>
          <span v-else-if="evento.dados.origem"> · {{ rotulo(evento.dados.origem) }}</span>
        </li>
      </ul>
    </details>

    <div v-if="estornaveis.length" class="mt-4">
      <label class="rotulo-administrativo" for="financeiro-cobranca">Cobrança para análise de estorno</label>
      <select id="financeiro-cobranca" v-model="selecionado" class="campo-formulario w-full" :disabled="ocupado">
        <option value="">Selecione o ID</option>
        <option v-for="id in estornaveis" :key="id" :value="id">{{ id }}</option>
      </select>
      <label v-if="selecionado" class="mt-2 block">
        <input v-model="confirmado" type="checkbox" :disabled="ocupado" /> Confirmo a solicitação de análise para esta
        cobrança.
      </label>
      <button type="button" class="botao botao--contorno mt-3" :disabled="!selecionado || !confirmado || ocupado"
        @click="estornar">
        {{ operacao === 'estorno' ? 'Registrando…' : 'Solicitar análise de estorno' }}
      </button>
    </div>
    <p v-if="mensagem" class="mt-2" role="status">{{ mensagem }}</p>
    <p v-if="erro" class="mt-2" role="alert">{{ erro }}</p>
  </div>
</template>

<script>
import { formatarDataAdministrativa } from '@/compartilhado/utilitarios/formatacao'
import { formatarCentavos } from '../utilitarios/financeiro'

const valores = [
  { id: 'brutoCentavos', rotulo: 'Bruto' },
  { id: 'descontoCentavos', rotulo: 'Desconto' },
  { id: 'freteCentavos', rotulo: 'Frete' },
]

export default {
  name: 'FinanceiroPedido',
  props: { pedidoId: { type: String, required: true }, dados: { type: Object, required: true } },
  data() {
    return {
      selecionado: '', confirmado: false, operacao: '', mensagem: '', erro: '', solicitados: [],
      formas: { credito: 'Cartão de crédito', pix: 'PIX', boleto: 'Boleto' },
      tipos: {
        confirmacao: 'Estado confirmado', divergencia: 'Divergência', ignorado: 'Atualização fora de ordem',
        'solicitacao-estorno': 'Análise de estorno solicitada',
        'solicitacao-estorno-pos-venda': 'Reembolso do pós-venda solicitado',
        'estorno-pos-venda-confirmado': 'Reembolso do pós-venda confirmado',
        'conciliacao-solicitada': 'Conferência solicitada'
      },
      situacoesEstorno: {
        solicitado: 'Aguardando estorno manual', parcial: 'Estorno parcial confirmado',
        contestado: 'Cobrança contestada', efetivado: 'Estorno confirmado',
      },
      camposPedido: [...valores, { id: 'totalCentavos', rotulo: 'Total do pedido' }],
      camposProvedor: [
        ...valores, { id: 'taxasCentavos', rotulo: 'Taxas do vendedor' },
        { id: 'liquidoCentavos', rotulo: 'Líquido informado' },
        { id: 'reembolsadoCentavos', rotulo: 'Estorno acumulado' },
      ],
    }
  },
  computed: {
    ocupado() { return Boolean(this.operacao) },
    tentativas() { return this.dados.tentativas || [] },
    solicitacoes() { return this.dados.solicitacoes || [] },
    estornaveis() {
      if (!this.dados.podeSolicitarEstorno) return []
      const bloqueios = this.solicitacoes.filter((item) => !item.solicitacaoId || item.situacao !== 'efetivado')
      const anteriores = new Set([...this.solicitados, ...bloqueios.map((item) => item.pagamentoExterno)])
      return this.tentativas.filter(({ tipo, dados }) =>
        tipo === 'confirmacao' && ['aprovado', 'estorno-parcial'].includes(dados.situacao) && !anteriores.has(dados.id))
        .map(({ dados }) => dados.id)
    },
  },
  watch: { selecionado() { this.confirmado = false } },
  methods: {
    formatarCentavos, formatarDataAdministrativa,
    rotulo(valor) { return valor.replace(/-/g, ' ') },
    estornar() {
      if (!this.selecionado || !this.confirmado) return
      return this.executar('estorno', async () => {
        const { pagamentoExterno } = await this.$store.dispatch('solicitarEstorno', { id: this.pedidoId, pagamentoExterno: this.selecionado })
        this.solicitados.push(pagamentoExterno)
        this.selecionado = ''
        this.mensagem = 'Solicitação de análise registrada. A efetivação é manual no Mercado Pago.'
      })
    },
    reconciliar() {
      return this.executar('conciliacao', async () => {
        await this.$store.dispatch('administracao/reconciliarPagamento', this.pedidoId)
        this.mensagem = 'Conferência concluída.'
      })
    },
    async executar(operacao, acao) {
      if (this.ocupado) return
      this.operacao = operacao
      this.erro = ''
      this.mensagem = ''
      try {
        await acao()
        const pedido = await this.$store.dispatch('administracao/consultar', { colecao: 'pedidos', id: this.pedidoId })
        this.$emit('atualizado', pedido)
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.operacao = ''
      }
    },
  },
}
</script>
