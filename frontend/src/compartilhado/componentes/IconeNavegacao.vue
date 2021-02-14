<template>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="caminhos[nome]" />
  </svg>
</template>

<script>
const CAMINHOS_ICONES = {
  conta: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  visaoGeral: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  adicionar: 'M12 8v8m-4-4h8M3 3h18v18H3z',
  produtos: 'm12 3 9 5-9 5-9-5 9-5Zm9 5v8l-9 5-9-5V8m9 5v8',
  pedidos: 'M7 3h10v4H7zM7 5H4v16h16V5h-3M8 12h8m-8 4h8',
  sino: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0',
  loja: 'M3 10 5 4h14l2 6M3 10h18m-17 0v10h16V10M10 20v-6h4v6',
  sair: 'M10 17v4H4V3h6v4m5 1 4 4-4 4m-7-4h11',
  menu: 'M3 6h18M3 12h18M3 18h18',
  fechar: 'm6 6 12 12M18 6 6 18',
}

export default {
  name: 'IconeNavegacao',
  props: { nome: { type: String, required: true } },
  data() { return { caminhos: CAMINHOS_ICONES } },
}
</script>
