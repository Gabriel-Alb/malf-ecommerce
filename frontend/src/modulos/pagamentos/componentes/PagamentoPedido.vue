<template>
  <section aria-label="Pagamento" class="mt-4 rounded border border-solid borda-suave p-4" :aria-busy="ocupado">
    <p class="font-medium">{{ dados && dados.provedor ? 'Mercado Pago' : 'Pagamento' }}</p>
    <p class="mt-1 text-sm">Total · {{ formatarPreco(total) }}</p>
    <p v-if="mensagem" class="mt-2 text-sm texto-suave" role="status">{{ mensagem }}</p>
    <p v-if="erro" class="mt-2 text-sm" role="alert">{{ erro }}</p>
    <ul v-if="dados && dados.podeIniciar && formas.length" class="mt-2 pl-0 list-none text-sm texto-suave">
      <li v-for="forma in formas" :key="forma.id">
        {{ forma.rotulo }}<span v-if="forma.maximoParcelas > 1"> · até {{ forma.maximoParcelas }} parcelas, conforme
          condições do Mercado Pago</span>
      </li>
    </ul>
    <div class="mt-3 flex flex-wrap items-center justify-center gap-3" v-if="podeContinuar || podeAtualizar || erro">
      <button v-if="podeContinuar" type="button" class="botao" :disabled="ocupado" @click="iniciar">
        {{ rotuloAcao }}
      </button>
      <button v-if="podeAtualizar || (erro && !podeContinuar)" type="button"
        class="botao botao--contorno botao--compacto" :disabled="ocupado" @click="carregar(podeAtualizar || voltou)">
        Atualizar pagamento
      </button>
    </div>
  </section>
</template>

<script>
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { enderecoMercadoPagoSeguro } from '@/compartilhado/utilitarios/endereco-seguro'

const MENSAGENS = {
  aprovado: 'Pagamento aprovado.',
  'em-analise': 'Pagamento em análise pelo Mercado Pago.',
  recusado: 'Pagamento recusado.',
  cancelado: 'Pagamento cancelado.',
  expirado: 'Pagamento expirado.',
  estornado: 'Pagamento estornado.',
  'estorno-parcial': 'Estorno parcial confirmado.',
  contestado: 'Pagamento em contestação.',
}

export default {
  name: 'PagamentoPedido',
  props: { id: { type: String, required: true }, total: { type: Number, required: true }, retorno: { default: '' } },
  data() { return { dados: null, formas: [], erro: '', consultando: false, iniciando: false } },
  computed: {
    voltou() { return ['sucesso', 'falha', 'pendente'].includes(this.retorno) },
    ocupado() { return this.consultando || this.iniciando },
    podeContinuar() { return Boolean(this.dados && this.dados.podeIniciar && this.formas.length) },
    podeAtualizar() {
      return Boolean(this.dados && this.dados.podeReconciliar &&
        (this.dados.preferenciaEmConferencia || ['pendente', 'em-analise'].includes(this.dados.situacao)))
    },
    rotuloAcao() {
      if (this.iniciando) return 'Abrindo o Mercado Pago…'
      if (this.dados.preferenciaEmConferencia) return 'Recuperar acesso ao pagamento'
      if (this.dados.situacao === 'recusado') return 'Tentar novamente'
      return 'Continuar para o pagamento'
    },
    mensagem() {
      if (this.consultando) return 'Consultando pagamento…'
      if (!this.dados) return ''
      if (this.dados.preferenciaEmAnalise) return 'A loja precisa verificar a sessão de pagamento deste pedido.'
      if (this.dados.emRevisaoFinanceira) return 'A loja está analisando o pagamento deste pedido.'
      if (this.dados.preferenciaEmConferencia && this.dados.podeIniciar) return 'Estamos conferindo a sessão de pagamento. Você pode tentar recuperar o acesso.'
      if (MENSAGENS[this.dados.situacao]) return MENSAGENS[this.dados.situacao]
      if (!this.dados.disponivel) return 'O pagamento está temporariamente indisponível.'
      if (this.voltou || !this.dados.podeIniciar) return 'Aguardando confirmação do pagamento.'
      return ''
    },
  },
  watch: {
    retorno() { this.carregar(this.voltou) },
  },
  created() { this.carregar(this.voltou) },
  methods: {
    formatarPreco,
    async carregar(reconciliar) {
      if (this.ocupado) return
      this.consultando = true
      this.erro = ''
      try {
        if (reconciliar) {
          try {
            this.dados = await this.$store.dispatch('reconciliarPagamento', this.id)
            this.$emit('atualizado')
          } catch (erro) {
            this.erro = erro.message
          }
        }
        if (!reconciliar || this.erro) this.dados = await this.$store.dispatch('consultarPagamento', this.id)
        if (this.dados.podeIniciar && !this.formas.length) this.formas = await this.$store.dispatch('listarFormasPagamento')
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.consultando = false
      }
    },
    async iniciar() {
      if (this.ocupado || !this.podeContinuar) return
      this.erro = ''
      this.iniciando = true
      try {
        const dados = await this.$store.dispatch('iniciarPagamento', this.id)
        const endereco = enderecoMercadoPagoSeguro(dados.endereco)
        if (!endereco) throw new Error('O Mercado Pago não retornou um endereço de pagamento válido.')
        window.location.assign(endereco)
      } catch (erro) {
        this.erro = erro.message
        try { this.dados = await this.$store.dispatch('consultarPagamento', this.id) } catch { /* Mantém a mensagem da tentativa. */ }
        this.iniciando = false
      }
    },
  },
}
</script>
