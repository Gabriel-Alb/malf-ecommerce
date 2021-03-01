<template>
  <section>
    <h1 class="titulo-pagina">Categorias</h1>
    <div class="painel-administrativo mt-5 p-4 sm:p-6">
      <form class="flex flex-wrap items-end gap-3" @submit.prevent="salvar">
        <label class="text-sm">Identificador
          <input v-model.trim="id" :disabled="Boolean(editando) || enviando" required pattern="[a-z0-9]+(-[a-z0-9]+)*"
            maxlength="60" class="campo-formulario block" placeholder="Ex. camisetas" />
        </label>
        <label class="text-sm">Nome
          <input v-model.trim="rotulo" :disabled="enviando" class="campo-formulario block" maxlength="100" required />
        </label>
        <label class="text-sm">Status
          <select v-model="ativo" :disabled="enviando" class="campo-formulario block">
            <option :value="true">Ativa</option>
            <option :value="false">Inativa</option>
          </select>
        </label>
        <button type="submit" class="botao botao--compacto" :disabled="enviando">{{ editando ? 'Salvar' : 'Cadastrar categoria' }}</button>
        <button v-if="editando" type="button" class="botao botao--contorno botao--compacto" :disabled="enviando"
          @click="limpar">Cancelar</button>
      </form>
      <p v-if="mensagem" class="mt-3 text-sm" role="status">{{ mensagem }}</p>
      <p v-if="erro" class="mt-3 text-sm" role="alert">{{ erro }}</p>
      <p v-if="simulacao && erroCategorias" class="mt-3 text-sm" role="alert">
        {{ erroCategorias }}
        <button type="button" class="link-textual" @click="$store.dispatch('produtos/carregarCategorias')">Tentar
          novamente</button>
      </p>
      <p v-else-if="!itensDaPagina.length && !carregandoColecao && !erroColecao" class="mt-4 text-sm">Nenhuma categoria
        cadastrada.</p>
      <ul v-if="itensDaPagina.length" class="mt-5 space-y-3 list-none p-0">
        <li v-for="categoria in itensDaPagina" :key="categoria.id" class="flex flex-wrap items-center gap-3">
          <span class="mr-auto text-sm">{{ categoria.rotulo }}<span v-if="categoria.ativo === false"
              class="texto-suave"> · Inativa</span></span>
          <button type="button" class="link-textual" :disabled="enviando" :aria-label="'Editar ' + categoria.rotulo"
            @click="editar(categoria)">Editar</button>
          <button type="button" class="link-textual" :disabled="enviando" :aria-label="'Excluir ' + categoria.rotulo"
            @click="excluir(categoria)">Excluir</button>
        </li>
      </ul>
      <PaginacaoAdministrativa :pagina="pagina" :ultima-pagina="ultimaPagina" :carregando="carregandoColecao"
        :erro="erroColecao" @navegar="irParaPagina" @recarregar="carregarColecao()" />
    </div>
  </section>
</template>

<script>
import PaginacaoAdministrativa from '@/modulos/administracao/componentes/PaginacaoAdministrativa.vue'
import { criarColecaoAdministrativa } from '@/modulos/administracao/utilitarios/colecao-administrativa'
export default {
  name: 'TelaCategoriasAdministrativas',
  mixins: [criarColecaoAdministrativa('categorias')],
  components: { PaginacaoAdministrativa },
  data() { return { id: '', rotulo: '', ativo: true, editando: '', enviando: false, mensagem: '', erro: '' } },
  computed: {
    itensDemonstracao() { return this.$store.state.produtos.categorias },
    erroCategorias() { return this.$store.state.produtos.erroCategorias },
  },
  methods: {
    editar(categoria) {
      this.editando = categoria.id
      this.id = categoria.id
      this.rotulo = categoria.rotulo
      this.ativo = categoria.ativo !== false
      this.mensagem = ''
      this.erro = ''
    },
    limpar() {
      this.editando = ''
      this.id = ''
      this.rotulo = ''
      this.ativo = true
    },
    async executar(operacao, dados, mensagem) {
      if (this.enviando) return
      this.enviando = true
      this.erro = ''
      this.mensagem = ''
      try {
        await this.$store.dispatch('administracao/' + operacao, dados)
        this.carregarColecao()
        this.mensagem = mensagem
        this.limpar()
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.enviando = false
      }
    },
    salvar() {
      return this.executar('salvarCategoria', { id: this.id, rotulo: this.rotulo, ativo: this.ativo, novo: !this.editando }, 'Categoria salva.')
    },
    excluir(categoria) {
      if (window.confirm('Excluir a categoria ' + categoria.rotulo + '?')) {
        return this.executar('removerCategoria', categoria.id, 'Categoria excluída.')
      }
    },
  },
}
</script>
