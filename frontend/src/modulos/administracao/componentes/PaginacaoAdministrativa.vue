<template>
  <div>
    <p v-if="carregando" class="estado-vazio-administrativo" role="status">Carregando registros…</p>
    <div v-else-if="erro" class="p-4">
      <p class="erro-campo-administrativo mb-3" role="alert">{{ erro }}</p>
      <button type="button" class="botao botao--contorno botao--compacto" @click="$emit('recarregar')">Tentar
        novamente</button>
    </div>
    <nav v-else-if="ultimaPagina > 1" class="flex flex-wrap items-center gap-3 p-4" aria-label="Páginas da lista">
      <button type="button" class="botao botao--contorno botao--compacto" :disabled="pagina === 1"
        @click="$emit('navegar', pagina - 1)">Anterior</button>
      <span role="status">Página {{ pagina }} de {{ ultimaPagina }}</span>
      <button type="button" class="botao botao--contorno botao--compacto" :disabled="pagina === ultimaPagina"
        @click="$emit('navegar', pagina + 1)">Próxima</button>
    </nav>
  </div>
</template>

<script>
export default {
  name: 'PaginacaoAdministrativa',
  props: {
    pagina: { type: Number, required: true },
    ultimaPagina: { type: Number, required: true },
    carregando: { type: Boolean, default: false },
    erro: { type: String, default: '' },
  },
}
</script>

<style scoped>
.botao:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
