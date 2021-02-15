<template>
  <div class="recipiente pt-8 pb-14 sm:pt-11 sm:pb-16">
    <h1 class="titulo-pagina">Produtos</h1>

    <div
      class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mt-4 sm:mt-6 pb-2 border-0 border-b border-solid borda-suave">
      <div class="flex flex-wrap gap-x-5 gap-y-1 sm:gap-x-7" role="group" aria-label="Filtrar por categoria">
        <button v-for="categoria in categorias" :key="categoria.id" type="button"
          class="bg-transparent border-0 border-b border-solid px-0 py-3 text-sm hover:border-black transition-colors duration-200"
          :class="categoriaSelecionada === categoria.id ? 'border-black' : 'border-transparent'"
          :aria-pressed="categoriaSelecionada === categoria.id" aria-controls="resultados-catalogo"
          @click="categoriaSelecionada = categoria.id">
          {{ categoria.rotulo }}
        </button>
      </div>

      <div class="flex items-center gap-3">
        <label for="ordenar-preco" class="text-xs texto-suave">Ordenar por</label>
        <select id="ordenar-preco" v-model="ordemClassificacao" aria-controls="resultados-catalogo"
          class="campo-formulario">
          <option value="padrao">Destaques</option>
          <option value="crescente">Menor preço</option>
          <option value="decrescente">Maior preço</option>
        </select>
      </div>
    </div>

    <form class="mt-4 flex flex-wrap items-end gap-3" role="search" aria-label="Pesquisar produtos"
      @submit.prevent="irParaPagina(1)">
      <label class="text-sm">Nome do produto
        <input v-model.trim="busca" type="search" maxlength="160" class="campo-formulario block" />
      </label>
      <label class="text-sm">Cor
        <input v-model.trim="cor" maxlength="80" class="campo-formulario block" />
      </label>
      <label class="text-sm">Tamanho
        <select v-model="tamanho" class="campo-formulario block">
          <option value="">Todos</option>
          <option v-for="opcao in tamanhos" :key="opcao">{{ opcao }}</option>
        </select>
      </label>
      <label class="text-sm">Disponibilidade
        <select v-model="disponivel" class="campo-formulario block">
          <option value="">Todos</option>
          <option value="true">Em estoque</option>
          <option value="false">Esgotado</option>
        </select>
      </label>
      <button type="submit" class="botao botao--contorno botao--compacto">Aplicar filtros</button>
    </form>

    <p v-if="erroCategorias" class="mt-4 text-sm" role="alert">
      {{ erroCategorias }}
      <button type="button" class="link-textual" @click="$store.dispatch('produtos/carregarCategorias')">Recarregar
        categorias</button>
    </p>


    <p v-if="!carregandoCatalogo && !erroCatalogo" class="text-xs texto-suave mt-4 mb-4" role="status"
      aria-live="polite" aria-atomic="true">
      {{ total }}
      {{ total === 1 ? 'produto' : 'produtos' }}
    </p>

    <section id="resultados-catalogo" aria-label="Lista de produtos">
      <p v-if="carregandoCatalogo" class="py-12 text-sm texto-suave" role="status">Carregando produtos…</p>
      <div v-else-if="erroCatalogo" class="py-12 text-sm">
        <p role="alert">{{ erroCatalogo }}</p>
        <button type="button" class="botao botao--contorno botao--compacto mt-3" @click="recarregarCatalogo">Tentar
          novamente</button>
      </div>
      <GradeProdutos v-else-if="produtosFiltrados.length" :produtos="produtosFiltrados" />
      <p v-else class="py-12 texto-suave">Nenhum produto corresponde aos filtros.</p>
    </section>
    <nav v-if="!erroCatalogo && (pagina > 1 || pagina * porPagina < total)" class="mt-6 flex items-center gap-3"
      aria-label="Páginas do catálogo">
      <button type="button" class="botao botao--contorno botao--compacto" :disabled="pagina === 1 || carregandoCatalogo"
        @click="irParaPagina(pagina - 1)">Anterior</button>
      <span role="status">Página {{ pagina }}</span>
      <button type="button" class="botao botao--contorno botao--compacto"
        :disabled="pagina * porPagina >= total || carregandoCatalogo" @click="irParaPagina(pagina + 1)">Próxima</button>
    </nav>
  </div>
</template>

<script>
import GradeProdutos from '../componentes/GradeProdutos.vue'
import { TAMANHOS_PRODUTO } from '../utilitarios/produtos'

export default {
  name: 'TelaProdutos',
  components: { GradeProdutos },
  data() {
    return {
      categoriaSelecionada: 'todos', ordemClassificacao: 'padrao', busca: '', cor: '', tamanho: '', tamanhos: TAMANHOS_PRODUTO, disponivel: '',
      pagina: 1, porPagina: 12, total: 0, produtosFiltrados: [], carregandoCatalogo: true, erroCatalogo: '',
      controle: null,
    }
  },
  computed: {
    categorias() { return [{ id: 'todos', rotulo: 'Todos' }, ...this.$store.state.produtos.categorias.filter((item) => item.ativo !== false)] },
    erroCategorias() { return this.$store.state.produtos.erroCategorias },
  },
  watch: {
    categoriaSelecionada() { this.irParaPagina(1) },
    ordemClassificacao() { this.irParaPagina(1) },
  },
  created() {
    this.$store.dispatch('produtos/carregarCategorias')
    this.recarregarCatalogo()
  },
  beforeDestroy() {
    if (this.controle) this.controle.abort()
  },
  methods: {
    irParaPagina(pagina) {
      this.pagina = pagina
      return this.recarregarCatalogo()
    },
    async recarregarCatalogo() {
      if (this.controle) this.controle.abort()
      const controle = new AbortController()
      this.controle = controle
      this.carregandoCatalogo = true
      this.erroCatalogo = ''
      try {
        const dados = await this.$store.dispatch('produtos/listar', {
          categoria: this.categoriaSelecionada === 'todos' ? undefined : this.categoriaSelecionada,
          ordem: this.ordemClassificacao, busca: this.busca.trim(), cor: this.cor.trim(), tamanho: this.tamanho || undefined,
          disponivel: this.disponivel ? this.disponivel === 'true' : undefined,
          pagina: this.pagina, porPagina: this.porPagina, sinal: controle.signal,
        })
        if (controle.signal.aborted) return
        this.produtosFiltrados = dados.itens
        this.total = dados.total
      } catch (erro) {
        if (!controle.signal.aborted) this.erroCatalogo = erro.message
      } finally {
        if (!controle.signal.aborted) this.carregandoCatalogo = false
      }
    },
  },
}
</script>
