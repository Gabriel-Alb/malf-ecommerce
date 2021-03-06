<template>
  <section class="superficie p-5 sm:p-6">
    <h2 class="text-lg font-medium">Resumo do pedido</h2>

    <ul v-if="mostrarItens" class="m-0 mt-4 p-0 space-y-3 list-none" aria-label="Produtos do pedido">
      <li v-for="item in itens" :key="item.linhaId || [item.produto.id, item.tamanho, item.variacaoId].join('-')"
        class="flex items-start gap-3 text-sm">
        <img v-if="item.produto.imagem" :src="item.produto.imagem" alt="" width="1122" height="1402"
          class="w-12 h-auto flex-shrink-0" />
        <div class="flex-1 min-w-0">
          <p class="font-medium leading-snug">{{ item.produto.nome }}</p>
          <p class="mt-1 text-xs texto-suave">Tam. {{ item.tamanho }}<span v-if="item.cor"> · {{ item.cor }}</span> ·
            Qtd. {{ item.quantidade }}</p>
        </div>
        <span class="whitespace-nowrap tabular-nums">{{ formatarPreco(item.subtotal == null ? (item.preco == null ?
          item.produto.preco : item.preco) * item.quantidade : item.subtotal) }}</span>
      </li>
    </ul>

    <dl class="m-0 mt-4 space-y-2 text-sm">
      <div class="flex justify-between gap-3">
        <dt>Subtotal</dt>
        <dd class="m-0 whitespace-nowrap tabular-nums">{{ formatarPreco(subtotal) }}</dd>
      </div>
      <div v-if="desconto > 0" class="flex justify-between gap-3">
        <dt>Desconto</dt>
        <dd class="m-0 whitespace-nowrap tabular-nums">− {{ formatarPreco(desconto) }}</dd>
      </div>
      <div class="flex justify-between gap-3">
        <dt>Frete<span v-if="modalidadeFrete" class="texto-suave"> · {{ modalidadeFrete.nome }}</span></dt>
        <dd class="m-0 whitespace-nowrap tabular-nums">{{ modalidadeFrete ? formatarPreco(modalidadeFrete.preco) : 'A calcular' }}</dd>
      </div>
      <div class="flex justify-between gap-3 pt-3 border-0 border-t border-solid borda-suave text-base font-medium">
        <dt>{{ modalidadeFrete ? 'Total' : 'Total parcial' }}</dt>
        <dd class="m-0 whitespace-nowrap tabular-nums">{{ formatarPreco(total) }}</dd>
      </div>
    </dl>

    <slot />
  </section>
</template>

<script>
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'

export default {
  name: 'ResumoPedido',
  props: {
    itens: { type: Array, required: true },
    modalidadeFrete: { type: Object, default: null },
    subtotal: { type: Number, required: true },
    desconto: { type: Number, default: 0 },
    total: { type: Number, required: true },
    mostrarItens: Boolean,
  },
  methods: { formatarPreco },
}
</script>
