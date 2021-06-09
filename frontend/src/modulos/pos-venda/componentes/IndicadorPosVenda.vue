<template>
  <span class="indicador-administrativo" :class="tom">{{ rotuloSituacao(situacao) }}</span>
</template>

<script>
import { rotuloSituacao } from '../utilitarios/pos-venda'

const TONS = {
  'em-analise': 'aviso',
  'aguardando-postagem': 'aviso',
  'aguardando-reembolso': 'aviso',
  'aguardando-envio-substituicao': 'aviso',
  aprovada: 'sucesso',
  reembolsada: 'sucesso',
  concluida: 'sucesso',
  recusada: 'perigo',
  cancelada: 'perigo',
}

export default {
  name: 'IndicadorPosVenda',
  props: { situacao: { type: String, required: true } },
  computed: {
    tom() {
      const tom = TONS[this.situacao]
      return tom ? 'indicador-administrativo--' + tom : null
    },
  },
  methods: { rotuloSituacao },
}
</script>
