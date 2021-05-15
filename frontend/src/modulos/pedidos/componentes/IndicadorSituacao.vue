<template>
  <span class="indicador-administrativo" :class="tom ? 'indicador-administrativo--' + tom : null">{{ rotulo }}</span>
</template>

<script>
import { SITUACOES_PEDIDO, SITUACOES_PAGAMENTO } from '../utilitarios/pedidos'
import { SITUACOES_EXPEDICAO } from '../utilitarios/expedicao'

const TONS = {
  'aguardando-pagamento': 'aviso', 'aguardando-envio': 'aviso', pendente: 'aviso',
  pago: 'sucesso', aprovado: 'sucesso', entregue: 'sucesso', cancelado: 'perigo', recusado: 'perigo',
  'aguardando-preparacao': 'aviso', 'aguardando-postagem': 'aviso', bloqueado: 'perigo', devolvido: 'perigo',
}

export default {
  name: 'IndicadorSituacao',
  props: {
    situacao: { type: String, required: true },
    pagamento: { type: Boolean, default: false },
    expedicao: { type: Boolean, default: false },
  },
  computed: {
    tom() { return TONS[this.situacao] },
    rotulo() {
      if (this.expedicao) return SITUACOES_EXPEDICAO[this.situacao] || this.situacao
      const opcoes = this.pagamento ? SITUACOES_PAGAMENTO : SITUACOES_PEDIDO
      const opcao = opcoes.find((item) => item.id === this.situacao)
      return opcao ? opcao.rotulo : this.situacao
    },
  },
}
</script>
