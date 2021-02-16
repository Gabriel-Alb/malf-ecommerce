<template>
  <div class="grade-produtos grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-9">
    <CartaoProduto v-for="produto in produtos" :key="produto.id" :produto="produto" />
  </div>
</template>

<script>
import CartaoProduto from './CartaoProduto.vue'

export default {
  name: 'GradeProdutos',
  components: { CartaoProduto },
  props: { produtos: { type: Array, required: true } },
}
</script>

<style scoped>
@media (min-width: 901px) {
  .grade-produtos {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
