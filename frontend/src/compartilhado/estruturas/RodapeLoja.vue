<template>
  <footer class="rodape">
    <div class="recipiente flex flex-wrap items-center justify-between gap-6 py-7 sm:py-9">
      <router-link class="logotipo" to="/" aria-label="MALF — Início">MALF</router-link>
      <nav class="flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Navegação do rodapé">
        <router-link to="/">Início</router-link>
        <router-link to="/produtos">Produtos</router-link>
      </nav>
    </div>
  </footer>
</template>

<script>
export default { name: 'RodapeLoja' }
</script>

<style scoped>
.rodape {
  background: var(--cor-preta);
  color: var(--cor-branca);
}


.rodape nav a:hover {
  text-decoration: underline;
  text-underline-offset: 5px;
}
</style>
