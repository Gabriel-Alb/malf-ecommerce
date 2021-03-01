<template>
  <section>
    <router-link :to="{ name: 'produtos-administrativos' }" class="link-administrativo text-sm">Produtos
      cadastrados</router-link>
    <header class="cabecalho-pagina-administrativa mt-3">
      <div>
        <h1 class="titulo-pagina">{{ produto ? produto.nome : 'Produto não encontrado' }}</h1>
        <p v-if="produto" class="mt-2 text-sm texto-suave">{{ produto.sku }}</p>
      </div>
      <router-link v-if="produto" :to="{ name: 'editar-produto', params: { id: produto.id } }" class="botao">
        Editar produto
      </router-link>
    </header>
    <div v-if="produto" class="grid gap-5 lg:grid-cols-3">
      <div class="painel-administrativo p-4 sm:p-6">
        <img :src="produto.imagem" :alt="produto.textoAlternativoImagem" class="imagem-detalhe-produto" />
        <div v-if="produto.imagens.length" class="grid grid-cols-3 gap-2 mt-3">
          <img v-for="(imagem, indice) in produto.imagens" :key="indice" :src="imagem"
            :alt="produto.nome + ' — imagem ' + (indice + 2)" class="imagem-adicional-produto" />
        </div>
      </div>
      <div class="grid gap-5 content-start lg:col-span-2">
        <section class="painel-administrativo p-4 sm:p-6">
          <h2 class="titulo-secao-administrativa mb-4">Informações</h2>
          <dl class="grid grid-cols-2 m-0 gap-x-4 gap-y-3 sm:grid-cols-3 text-sm">
            <div>
              <dt class="texto-suave">Categoria</dt>
              <dd class="ml-0 font-medium">{{ categoria }}</dd>
            </div>
            <div>
              <dt class="texto-suave">Cor</dt>
              <dd class="ml-0 font-medium">{{ produto.cor }}</dd>
            </div>
            <div>
              <dt class="texto-suave">Preço</dt>
              <dd class="ml-0 font-medium">{{ formatarPreco(produto.preco) }}</dd>
            </div>
            <div>
              <dt class="texto-suave">Status</dt>
              <dd class="ml-0"><span class="indicador-administrativo"
                  :class="{ 'indicador-administrativo--sucesso': produto.ativo }">{{ produto.ativo ? 'Ativo' : 'Inativo'
                  }}</span></dd>
            </div>
            <div>
              <dt class="texto-suave">Vendidos</dt>
              <dd class="ml-0 font-medium">{{ $store.state.simulacao ? quantidadeVendida(produto.id) :
                produto.unidadesVendidas }}</dd>
            </div>
          </dl>
          <p class="mt-4 text-sm whitespace-pre-line">{{ produto.descricao }}</p>
          <ul v-if="produto.caracteristicas.length" class="mt-3 mb-0 pl-5 text-sm texto-suave">
            <li v-for="(caracteristica, indice) in produto.caracteristicas" :key="indice">{{ caracteristica }}</li>
          </ul>
        </section>
        <section class="painel-administrativo overflow-hidden">
          <div class="flex flex-wrap justify-between items-center gap-2 p-4 sm:p-6">
            <h2 class="titulo-secao-administrativa">Estoque por tamanho</h2>
            <span class="text-sm texto-suave">{{ somarEstoque(produto) }} unidades</span>
          </div>
          <table class="tabela-administrativa">
            <thead>
              <tr>
                <th v-if="produto.variacoes.length" scope="col">Cor</th>
                <th scope="col">Tamanho</th>
                <th scope="col">Quantidade</th>
                <th scope="col">Disponibilidade</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in estoqueExibido" :key="item.id">
                <td v-if="produto.variacoes.length">{{ item.cor }}</td>
                <td>{{ item.tamanho }}</td>
                <td>{{ item.estoque }}</td>
                <td>{{ item.estoque ? 'Disponível' : 'Esgotado' }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </div>
  </section>
</template>

<script>
import { mapGetters } from 'vuex'
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { TAMANHOS_PRODUTO, somarEstoque } from '../utilitarios/produtos'

export default {
  name: 'TelaDetalhesProdutoAdministrativo',
  props: { registro: { type: Object, default: null } },
  computed: {
    ...mapGetters('pedidos', ['quantidadeVendida']),
    produto() { return this.$store.state.simulacao ? this.$store.getters['produtos/administrativoPorId'](this.$route.params.id) : this.registro },
    estoqueExibido() {
      if (this.produto.variacoes.length) return this.produto.variacoes
      return TAMANHOS_PRODUTO.filter((tamanho) => tamanho in this.produto.estoque)
        .map((tamanho) => ({ id: tamanho, tamanho, estoque: this.produto.estoque[tamanho] }))
    },
    categoria() {
      const item = this.$store.state.produtos.categorias.find((entrada) => String(entrada.id) === String(this.produto.categoria))
      return item ? item.rotulo : this.produto.categoria
    },
  },
  created() { this.$store.dispatch('produtos/carregarCategorias') },
  methods: { formatarPreco, somarEstoque },
}
</script>

<style scoped>
.imagem-detalhe-produto {
  width: 100%;
  max-height: 430px;
  object-fit: contain;
  background: #f5f5f5;
}

.imagem-adicional-produto {
  width: 100%;
  height: 80px;
  object-fit: cover;
}
</style>
