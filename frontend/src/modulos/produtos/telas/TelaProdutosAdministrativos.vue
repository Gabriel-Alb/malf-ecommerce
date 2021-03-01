<template>
  <section>
    <header class="cabecalho-pagina-administrativa">
      <div>
        <h1 class="titulo-pagina">Produtos cadastrados</h1>
        <p class="mt-2 text-sm texto-suave">Gerencie seu catálogo e acompanhe o estoque.</p>
      </div>
      <router-link :to="{ name: 'adicionar-produto' }" class="botao">Adicionar produto</router-link>
    </header>

    <p v-if="mensagem" class="mensagem-administrativa mb-5" role="status">{{ mensagem }}</p>
    <p v-if="erro" class="erro-campo-administrativo mb-5" role="alert">{{ erro }}</p>
    <p v-if="erroCategorias" class="erro-campo-administrativo mb-4" role="alert">
      {{ erroCategorias }} <button type="button" class="link-textual"
        @click="$store.dispatch('produtos/carregarCategorias')">Recarregar categorias</button>
    </p>
    <div class="painel-administrativo">
      <div class="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
        <label>
          <span class="rotulo-administrativo">Buscar produto</span>
          <input v-model.trim="busca" type="search" class="campo-formulario w-full" placeholder="Nome ou SKU" />
        </label>
        <label>
          <span class="rotulo-administrativo">Categoria</span>
          <select v-model="categoria" class="campo-formulario w-full">
            <option value="">Todas as categorias</option>
            <option v-for="item in categorias" :key="item.id" :value="item.id">{{ item.rotulo }}</option>
          </select>
        </label>
        <label>
          <span class="rotulo-administrativo">Disponibilidade</span>
          <select v-model="disponibilidade" class="campo-formulario w-full">
            <option value="">Todas</option>
            <option value="disponivel">Disponível</option>
            <option value="baixo">Estoque baixo</option>
            <option value="esgotado">Esgotado</option>
          </select>
        </label>
        <label>
          <span class="rotulo-administrativo">Status</span>
          <select v-model="situacao" class="campo-formulario w-full">
            <option value="">Todos os status</option>
            <option value="ativo">Ativo</option>
            <option value="inativo">Inativo</option>
          </select>
        </label>
      </div>

      <div v-if="itensDaPagina.length" class="overflow-x-auto" tabindex="0" aria-label="Tabela de produtos">
        <table class="tabela-administrativa tabela-estoque">
          <thead>
            <tr>
              <th scope="col">Produto</th>
              <th scope="col">SKU</th>
              <th scope="col">Categoria</th>
              <th scope="col">Preço</th>
              <th scope="col">Estoque</th>
              <th scope="col">Vendidos</th>
              <th scope="col">Status</th>
              <th scope="col">Ações</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="produto in itensDaPagina" :key="produto.id">
              <td>
                <div class="flex items-center gap-3">
                  <img v-if="produto.imagem" :src="produto.imagem" alt="" loading="lazy" decoding="async" width="40"
                    height="50" class="miniatura-administrativa" />
                  <span v-else class="miniatura-administrativa" aria-hidden="true"></span>
                  <span class="font-medium">{{ produto.nome }}</span>
                </div>
              </td>
              <td class="whitespace-nowrap">{{ produto.sku }}</td>
              <td>{{ nomeCategoria(produto.categoria) }}</td>
              <td class="whitespace-nowrap tabular-nums">{{ formatarPreco(produto.preco) }}</td>
              <td>
                <span v-if="nivelEstoque(produto) === 'esgotado'"
                  class="indicador-administrativo indicador-administrativo--perigo">Esgotado</span>
                <span v-else-if="nivelEstoque(produto) === 'baixo'"
                  class="indicador-administrativo indicador-administrativo--aviso">{{ somarEstoque(produto) }} ·
                  Baixo</span>
                <span v-else class="tabular-nums">{{ somarEstoque(produto) }}</span>
              </td>
              <td class="tabular-nums">{{ simulacao ? quantidadeVendida(produto.id) : produto.unidadesVendidas }}</td>
              <td><span class="indicador-administrativo"
                  :class="{ 'indicador-administrativo--sucesso': produto.ativo }">{{ produto.ativo ? 'Ativo' : 'Inativo'
                  }}</span></td>
              <td>
                <div class="acoes-linha-administrativa">
                  <router-link :to="{ name: 'detalhes-produto-administrativo', params: { id: produto.id } }"
                    class="link-administrativo">Visualizar</router-link>
                  <router-link :to="{ name: 'editar-produto', params: { id: produto.id } }"
                    class="link-administrativo">Editar</router-link>
                  <button type="button" class="link-administrativo remover-administrativo" :disabled="removendo"
                    @click="remover(produto)">Excluir</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="!carregandoColecao && !erroColecao" class="estado-vazio-administrativo">Nenhum produto encontrado.
      </p>
      <PaginacaoAdministrativa :pagina="pagina" :ultima-pagina="ultimaPagina" :carregando="carregandoColecao"
        :erro="erroColecao" @navegar="irParaPagina" @recarregar="carregarColecao()" />
    </div>
  </section>
</template>

<script>
import PaginacaoAdministrativa from '@/modulos/administracao/componentes/PaginacaoAdministrativa.vue'
import { criarColecaoAdministrativa } from '@/modulos/administracao/utilitarios/colecao-administrativa'
import { mapGetters, mapState } from 'vuex'
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { nivelEstoque, somarEstoque } from '../utilitarios/produtos'

export default {
  name: 'TelaProdutosAdministrativos',
  mixins: [criarColecaoAdministrativa('produtos')],
  components: { PaginacaoAdministrativa },
  data() {
    return {
      busca: '', categoria: '', disponibilidade: '', situacao: '', erro: '', mensagem: '', removendo: false,
    }
  },
  computed: {
    ...mapState({ produtos: (estado) => estado.produtos.itens }),
    categorias() { return this.$store.state.produtos.categorias },
    erroCategorias() { return this.$store.state.produtos.erroCategorias },
    ...mapGetters('pedidos', ['quantidadeVendida']),
    resultadoSalvamento() {
      const { salvo, saved: salvoLegado } = this.$route.query
      return salvo || (salvoLegado === 'edit' ? 'edicao' : salvoLegado === 'new' ? 'novo' : '')
    },
    filtrosColecao() {
      const { busca, categoria, disponibilidade, situacao } = this
      return { busca, categoria, disponibilidade, situacao }
    },
    itensDemonstracao() {
      const consulta = this.busca.toLocaleLowerCase('pt-BR')
      return this.produtos.filter((produto) => {
        const nivel = nivelEstoque(produto)
        const disponivel = this.disponibilidade === 'disponivel' ? nivel !== 'esgotado' : nivel === this.disponibilidade
        return (!consulta || [produto.nome, produto.sku].some((valor) => valor.toLocaleLowerCase('pt-BR').includes(consulta))) &&
          (!this.categoria || String(produto.categoria) === String(this.categoria)) &&
          (!this.disponibilidade || disponivel) &&
          (!this.situacao || produto.ativo === (this.situacao === 'ativo'))
      })
    },
  },
  watch: {
    resultadoSalvamento: {
      immediate: true,
      handler(salvo) {
        this.mensagem = salvo === 'novo' ? 'Produto cadastrado com sucesso.'
          : salvo === 'edicao' ? 'Produto atualizado com sucesso.' : ''
      },
    },
  },
  created() { this.$store.dispatch('produtos/carregarCategorias') },
  methods: {
    formatarPreco, nivelEstoque, somarEstoque,
    nomeCategoria(id) {
      const categoria = this.categorias.find((item) => item.id === id)
      return categoria ? categoria.rotulo : id
    },
    async remover(produto) {
      if (this.removendo || !window.confirm('Excluir “' + produto.nome + '” do catálogo?')) return
      this.mensagem = ''
      this.erro = ''
      this.removendo = true
      try {
        await this.$store.dispatch('produtos/remover', produto.id)
        this.carregarColecao()
        this.mensagem = 'Produto excluído.'
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.removendo = false
      }
    },
  },
}
</script>

<style scoped>
.tabela-estoque {
  min-width: 895px;
}

.tabela-estoque td:first-child {
  min-width: 190px;
}
</style>
