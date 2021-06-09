<template>
  <div>
    <p class="break-words">{{ titulo }} · <strong>{{ codigo }}</strong></p>
    <button type="button" class="botao botao--contorno botao--compacto mt-1" :disabled="carregando" @click="rastrear">
      {{ carregando ? 'Consultando…' : 'Consultar Correios' }} <span class="sr-only">para {{ titulo.toLowerCase() }}</span>
    </button>
    <p v-if="carregando" class="sr-only" role="status">Consultando o rastreamento.</p>
    <p v-if="erro" role="alert">{{ erro }}</p>
    <template v-if="rastreamento">
      <ul v-if="rastreamento.eventos.length" class="mt-2 list-disc pl-5" aria-label="Eventos de rastreamento">
        <li v-for="(evento, indice) in rastreamento.eventos" :key="indice">
          <time v-if="evento.ocorridoEm" :datetime="evento.ocorridoEm">{{ formatarDataAdministrativa(evento.ocorridoEm, true) }} · </time>
          {{ evento.descricao }}
          <span v-if="evento.localizacao" class="block texto-suave">{{ evento.localizacao }}</span>
        </li>
      </ul>
      <p v-else class="mt-1 texto-suave" role="status">Os Correios ainda não informaram eventos para este código.</p>
    </template>
  </div>
</template>

<script>
import { formatarDataAdministrativa } from '@/compartilhado/utilitarios/formatacao'

export default {
  name: 'RastreamentoPosVenda',
  props: {
    id: { type: String, required: true },
    codigo: { type: String, required: true },
    titulo: { type: String, required: true },
    etapa: { type: String, default: undefined },
    administrativo: { type: Boolean, default: false },
  },
  data: () => ({ carregando: false, rastreamento: null, erro: '' }),
  beforeDestroy() { if (this.controle) this.controle.abort() },
  methods: {
    formatarDataAdministrativa,
    async rastrear() {
      const controle = new AbortController()
      this.controle = controle
      this.carregando = true
      this.erro = ''
      this.rastreamento = null
      try {
        const rastreamento = await this.$store.dispatch('posVenda/rastrear', {
          id: this.id, administrativo: this.administrativo, etapa: this.etapa, sinal: controle.signal,
        })
        if (!controle.signal.aborted) this.rastreamento = rastreamento
      } catch (erro) {
        if (!controle.signal.aborted) this.erro = erro.message
      } finally {
        if (!controle.signal.aborted) this.carregando = false
      }
    },
  },
}
</script>
