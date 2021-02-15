<template>
  <article class="min-w-0">
    <router-link :to="{ name: 'produto', params: { id: produto.id } }" class="link-produto block">
      <div class="overflow-hidden superficie">
        <img :src="produto.imagem" :alt="produto.textoAlternativoImagem" width="1122" height="1402" loading="lazy"
          decoding="async" class="imagem-produto block w-full h-auto" />
      </div>
      <h3 class="nome-produto mt-3 text-sm font-medium leading-snug">{{ produto.nome }}</h3>
      <p class="mt-1 text-sm tabular-nums texto-suave">
        <del v-if="produto.precoOriginal > produto.preco" class="mr-1">{{ formatarPreco(produto.precoOriginal) }}</del>
        {{ precoFormatado }}
      </p>
      <p v-if="esgotado" class="mt-1 text-xs texto-suave">Esgotado</p>
    </router-link>
  </article>
</template>

<script>
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { somarEstoque } from '../utilitarios/produtos'

export default {
  name: 'CartaoProduto',
  props: {
    produto: { type: Object, required: true },
  },
  methods: { formatarPreco },
  computed: {
    esgotado() { return somarEstoque(this.produto) === 0 },
    precoFormatado() {
      return formatarPreco(this.produto.preco)
    },
  },
}
</script>

<style scoped>
.link-produto:hover .nome-produto {
  text-decoration: underline;
  text-underline-offset: 4px;
}

@media (prefers-reduced-motion: no-preference) {
  .imagem-produto {
    transition: transform 300ms ease-out;
  }

  .link-produto:hover .imagem-produto {
    transform: scale(1.025);
  }
}
</style>
