<template>
  <section class="painel-administrativo p-4" aria-labelledby="gerenciar-pos-venda">
    <h2 id="gerenciar-pos-venda" class="text-lg font-medium">Gerenciar solicitação</h2>
    <p v-if="!solicitacao.transicoes.length" class="mt-2 text-sm texto-suave">Não há movimentações disponíveis para esta situação.</p>
    <form v-else class="mt-3" @submit.prevent="confirmando ? enviar() : iniciarConfirmacao()">
      <fieldset class="min-w-0 m-0 p-0 border-0 space-y-4" :disabled="enviando || confirmando">
        <label class="block text-sm">
          Próxima ação
          <select v-model="campos.situacao" class="campo-formulario block w-full" required>
            <option value="">Selecione</option>
            <option v-for="situacao in solicitacao.transicoes" :key="situacao" :value="situacao">{{ acoes[situacao] || rotuloSituacao(situacao) }}</option>
          </select>
        </label>

        <label v-if="campos.situacao" class="block text-sm">
          Justificativa{{ exigeJustificativa ? '' : ' (opcional)' }}
          <textarea v-model.trim="campos.justificativa" rows="3" maxlength="1500" class="campo-formulario block w-full"
            :required="exigeJustificativa" />
        </label>

        <template v-if="campos.situacao === 'aguardando-postagem'">
          <label class="block text-sm">
            Instruções de postagem para o cliente
            <textarea v-model.trim="campos.instrucoes" rows="4" maxlength="2000" class="campo-formulario block w-full" required />
          </label>
          <label class="block text-sm">
            Código de autorização de postagem (opcional)
            <input v-model.trim="campos.codigoPostagem" maxlength="40" class="campo-formulario block w-full" />
          </label>
          <p class="text-sm texto-suave">Use o código gerado pela transportadora quando houver autorização de postagem.</p>
        </template>

        <label v-if="['em-transito', 'recebida'].includes(campos.situacao) && !solicitacao.codigoRastreamento" class="block text-sm">
          Rastreio da devolução (opcional)
          <input v-model.trim="campos.codigoRastreamento" maxlength="13" pattern="[A-Za-z]{2}[0-9]{9}[A-Za-z]{2}"
            class="campo-formulario block w-full" />
        </label>

        <label v-if="campos.situacao === 'substituicao-enviada'" class="block text-sm">
          Rastreio da substituição
          <input v-model.trim="campos.codigoSubstituicao" maxlength="13" pattern="[A-Za-z]{2}[0-9]{9}[A-Za-z]{2}"
            class="campo-formulario block w-full" required />
        </label>

        <fieldset v-if="conferindo" class="min-w-0 m-0 p-0 border-0">
          <legend class="font-medium">Conferência e recomposição de estoque</legend>
          <p class="mb-2 text-sm texto-suave">
            Informe quantas unidades recebidas e conferidas estão próprias para revenda.
            As demais unidades ficarão indisponíveis para revenda.
          </p>
          <label v-for="item in solicitacao.itens" :key="item.id"
            class="grid grid-cols-1 items-center gap-2 border-0 border-t border-solid borda-suave py-3 text-sm sm:grid-cols-2">
            <span class="break-words">{{ item.nome }} · {{ item.sku }} · {{ item.quantidade }} un.</span>
            <span>
              Unidades para revenda
              <input v-model.number="revenda[item.id]" type="number" min="0" :max="item.quantidade"
                class="campo-formulario block w-full" step="1" required />
            </span>
          </label>
        </fieldset>

        <p v-if="campos.situacao === 'aguardando-reembolso'" class="text-sm texto-suave">
          Registre a solicitação financeira antes de processar o valor indicado no Mercado Pago.
        </p>
        <label v-if="campos.situacao === 'reembolsada'" class="block text-sm">
          ID do reembolso no Mercado Pago
          <input v-model.trim="campos.reembolsoExternoId" inputmode="numeric" pattern="[0-9]+" maxlength="30"
            class="campo-formulario block w-full" required />
          <span class="block mt-1 texto-suave">A situação será atualizada após a conferência do reembolso no pagamento original.</span>
        </label>

        <button v-if="!confirmando" ref="revisar" type="submit" class="botao botao--compacto" :disabled="!campos.situacao">
          {{ exigeConfirmacao ? 'Revisar movimentação' : 'Registrar movimentação' }}
        </button>
      </fieldset>

      <div v-if="confirmando" class="mt-4">
        <p class="text-sm" role="status">Confirma a ação “{{ acoes[campos.situacao] || rotuloSituacao(campos.situacao) }}”?</p>
        <div class="mt-2 flex flex-wrap gap-3">
          <button ref="confirmar" type="submit" class="botao botao--compacto" :disabled="enviando">
            {{ enviando ? 'Registrando…' : 'Confirmar movimentação' }}
          </button>
          <button type="button" class="link-textual" :disabled="enviando" @click="voltar">Voltar</button>
        </div>
      </div>
      <p v-if="enviando" class="sr-only" role="status">Registrando movimentação…</p>
      <div v-if="erro" class="mt-3">
        <p ref="erro" class="erro-campo-administrativo" role="alert" tabindex="-1">{{ erro }}</p>
        <button type="button" class="link-textual mt-2 text-sm" @click="$emit('recarregar')">Recarregar solicitação</button>
      </div>
    </form>
  </section>
</template>

<script>
import { montarMovimentacao, prepararTentativa, solicitaConferencia, rotuloSituacao } from '../utilitarios/pos-venda'

const ACOES = {
  'em-analise': 'Iniciar análise',
  aprovada: 'Aprovar',
  recusada: 'Recusar',
  'aguardando-postagem': 'Registrar instruções de postagem',
  'em-transito': 'Registrar postagem e rastreio',
  recebida: 'Confirmar recebimento',
  'em-conferencia': 'Iniciar conferência',
  'aguardando-reembolso': 'Solicitar reembolso',
  reembolsada: 'Conciliar reembolso',
  'aguardando-envio-substituicao': 'Liberar envio da substituição',
  'substituicao-enviada': 'Registrar envio da substituição',
  concluida: 'Concluir',
  cancelada: 'Cancelar solicitação',
}

export default {
  name: 'MovimentacaoPosVenda',
  props: { solicitacao: { type: Object, required: true } },
  data() {
    return {
      campos: {
        situacao: '', justificativa: '', instrucoes: '', codigoPostagem: '',
        codigoRastreamento: '', codigoSubstituicao: '', reembolsoExternoId: '',
      },
      acoes: ACOES,
      revenda: Object.fromEntries(this.solicitacao.itens.map(({ id }) => [id, ''])),
      confirmando: false, enviando: false, erro: '',
    }
  },
  computed: {
    conferindo() { return solicitaConferencia(this.solicitacao, this.campos.situacao) },
    exigeJustificativa() { return ['aprovada', 'recusada', 'cancelada'].includes(this.campos.situacao) },
    exigeConfirmacao() {
      return this.conferindo || [
        'aprovada', 'recusada', 'cancelada', 'aguardando-reembolso', 'reembolsada', 'substituicao-enviada', 'concluida',
      ].includes(this.campos.situacao)
    },
  },
  methods: {
    rotuloSituacao,
    iniciarConfirmacao() {
      if (!this.exigeConfirmacao) return this.enviar()
      this.confirmando = true
      this.$nextTick(() => { if (this.$refs.confirmar) this.$refs.confirmar.focus() })
    },
    voltar() {
      this.confirmando = false
      this.$nextTick(() => { if (this.$refs.revisar) this.$refs.revisar.focus() })
    },
    async enviar() {
      if (this.enviando || !this.campos.situacao) return
      this.enviando = true
      this.erro = ''
      const { id } = this.solicitacao
      const dados = montarMovimentacao(this.solicitacao, this.campos, this.revenda)
      try {
        this.tentativa = prepararTentativa(this.tentativa, id, dados)
        const atualizado = await this.$store.dispatch('posVenda/movimentar', { id, chave: this.tentativa.chave, dados })
        this.$emit('atualizado', atualizado)
      } catch (erro) {
        this.erro = erro.message
        this.$nextTick(() => { if (this.$refs.erro) this.$refs.erro.focus() })
      } finally {
        this.enviando = false
      }
    },
  },
}
</script>
