<template>
  <div class="mt-3 text-sm">
    <dl class="grid gap-2">
      <div v-if="dados.forma">
        <dt class="font-medium">Forma</dt>
        <dd>{{ formas[dados.forma] || dados.forma }}</dd>
      </div>
      <div>
        <dt class="font-medium">Valor da cobrança</dt>
        <dd>{{ formatarPreco(dados.valorCentavos / 100) }}</dd>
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
      <div v-if="dados.divergencia">
        <dt class="font-medium">Divergência financeira</dt>
        <dd>{{ rotulo(dados.divergencia) }}</dd>
      </div>
    </dl>
    <div v-if="dados.eventos.length" class="mt-4">
      <h3 class="font-medium">Histórico financeiro</h3>
      <ul class="mt-1 space-y-2">
        <li v-for="evento in dados.eventos" :key="evento.id" class="break-words">
          {{ formatarDataAdministrativa(evento.criadoEm, true) }} · {{ tipos[evento.tipo] || evento.tipo }}
          <span v-if="evento.dados.situacao"> · {{ rotulo(evento.dados.situacao) }}</span>
          <span v-if="evento.tipo === 'confirmacao' && evento.dados.reembolsado > 0">
            · Estorno acumulado {{ formatarPreco(evento.dados.reembolsado / 100) }}
          </span>
          <span v-if="evento.dados.id"> · {{ evento.dados.id }}</span>
          <span v-if="evento.dados.divergencia"> · {{ rotulo(evento.dados.divergencia) }}</span>
        </li>
      </ul>
    </div>
    <div v-if="estornaveis.length" class="mt-4">
      <label class="rotulo-administrativo" for="financeiro-cobranca">Cobrança para análise de estorno</label>
      <select id="financeiro-cobranca" v-model="selecionado" class="campo-formulario w-full" :disabled="enviando">
        <option value="">Selecione o ID</option>
        <option v-for="id in estornaveis" :key="id" :value="id">{{ id }}</option>
      </select>
      <label v-if="selecionado" class="mt-2 block">
        <input v-model="confirmado" type="checkbox" :disabled="enviando" /> Confirmo a solicitação de análise para esta
        cobrança.
      </label>
      <button type="button" class="botao botao--contorno mt-3" :disabled="!selecionado || !confirmado || enviando"
        @click="estornar">
        {{ enviando ? 'Registrando…' : 'Solicitar análise de estorno' }}
      </button>
    </div>
    <p v-if="mensagem" class="mt-2" role="status">{{ mensagem }}</p>
    <p v-if="erro" class="mt-2" role="alert">{{ erro }}</p>
  </div>
</template>

<script>
import { formatarDataAdministrativa, formatarPreco } from '@/compartilhado/utilitarios/formatacao'

export default {
  name: 'FinanceiroPedido',
  props: { pedidoId: { type: String, required: true }, dados: { type: Object, required: true } },
  data() {
    return {
      selecionado: '', confirmado: false, enviando: false, mensagem: '', erro: '', solicitados: [],
      formas: { credito: 'Cartão de crédito', pix: 'PIX', boleto: 'Boleto' },
      tipos: {
        confirmacao: 'Estado confirmado', divergencia: 'Divergência', ignorado: 'Atualização fora de ordem',
        'solicitacao-estorno': 'Análise de estorno solicitada'
      }
    }
  },
  computed: {
    estornaveis() {
      if (!this.dados.podeSolicitarEstorno) return []
      const anteriores = new Set(this.solicitados)
      const recentes = new Map()
      for (const { tipo, dados } of this.dados.eventos) {
        if (tipo === 'solicitacao-estorno') anteriores.add(dados.id)
        if (tipo === 'confirmacao' && !recentes.has(dados.id)) recentes.set(dados.id, dados.situacao)
      }
      return Array.from(recentes).filter(([id, situacao]) => ['aprovado', 'estorno-parcial'].includes(situacao) && !anteriores.has(id))
        .map(([id]) => id)
    },
  },
  watch: { selecionado() { this.confirmado = false } },
  methods: {
    formatarPreco, formatarDataAdministrativa,
    rotulo(valor) { return valor.replace(/-/g, ' ') },
    async estornar() {
      if (!this.selecionado || !this.confirmado || this.enviando) return
      this.enviando = true
      this.erro = ''
      try {
        const { pagamentoExterno } = await this.$store.dispatch('solicitarEstorno', { id: this.pedidoId, pagamentoExterno: this.selecionado })
        this.solicitados.push(pagamentoExterno)
        this.selecionado = ''
        this.mensagem = 'Solicitação de análise registrada.'
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.enviando = false
      }
    },
  },
}
</script>
