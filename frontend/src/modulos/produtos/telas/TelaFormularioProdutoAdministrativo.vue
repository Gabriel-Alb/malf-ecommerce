<template>
  <section>
    <router-link :to="{ name: 'produtos-administrativos' }" class="link-administrativo text-sm">Produtos
      cadastrados</router-link>
    <header class="cabecalho-pagina-administrativa mt-3">
      <h1 class="titulo-pagina">{{ editando ? 'Editar produto' : 'Adicionar produto' }}</h1>
    </header>
    <p v-if="erroCategorias" class="erro-campo-administrativo mb-4" role="alert">
      {{ erroCategorias }} <button type="button" class="link-textual"
        @click="$store.dispatch('produtos/carregarCategorias')">Recarregar categorias</button>
    </p>
    <p v-if="editando && !produto" class="estado-vazio-administrativo painel-administrativo">Produto não encontrado.</p>
    <form v-else ref="formulario" class="grid gap-5 xl:grid-cols-3" novalidate :aria-busy="salvando"
      @submit.prevent="enviarFormulario">
      <div class="grid gap-5 xl:col-span-2">
        <section class="painel-administrativo p-4 sm:p-6">
          <h2 class="titulo-secao-administrativa mb-5">Informações do produto</h2>
          <div class="grid gap-4 sm:grid-cols-2">
            <label v-for="campo in camposTexto" :key="campo.chave" :class="campo.larguraDupla ? 'sm:col-span-2' : ''">
              <span class="rotulo-administrativo">{{ campo.rotulo }}</span>
              <input v-model.trim="rascunho[campo.chave]" :id="'produto-' + campo.chave" :maxlength="campo.limite"
                :inputmode="campo.modo || 'text'" class="campo-formulario w-full" :required="!campo.opcional"
                :aria-invalid="Boolean(erros[campo.chave])" :aria-describedby="idErro(campo.chave)" />
              <span v-if="erros[campo.chave]" :id="idErro(campo.chave)" class="erro-campo-administrativo block">{{
                erros[campo.chave] }}</span>
            </label>
            <label>
              <span class="rotulo-administrativo">Categoria</span>
              <select id="produto-categoria" v-model="rascunho.categoria" class="campo-formulario w-full" required
                :aria-invalid="Boolean(erros.categoria)" :aria-describedby="idErro('categoria')">
                <option value="" disabled>Selecione</option>
                <option v-for="item in categorias" :key="item.id" :value="item.id">{{ item.rotulo }}</option>
              </select>
              <span v-if="erros.categoria" :id="idErro('categoria')" class="erro-campo-administrativo block">{{
                erros.categoria }}</span>
            </label>
            <label class="sm:col-span-2">
              <span class="rotulo-administrativo">Descrição</span>
              <textarea id="produto-descricao" v-model.trim="rascunho.descricao" maxlength="2000" rows="4" required
                :aria-invalid="Boolean(erros.descricao)" :aria-describedby="idErro('descricao')"
                class="campo-formulario w-full"></textarea>
              <span v-if="erros.descricao" :id="idErro('descricao')" class="erro-campo-administrativo block">{{
                erros.descricao }}</span>
            </label>
            <label class="sm:col-span-2">
              <span class="rotulo-administrativo">Características</span>
              <textarea v-model.trim="rascunho.caracteristicas" maxlength="2000" rows="3"
                placeholder="Uma característica por linha" class="campo-formulario w-full"></textarea>
              <span v-if="erros.caracteristicas" class="erro-campo-administrativo block">{{ erros.caracteristicas
                }}</span>
            </label>
          </div>
        </section>

        <fieldset class="painel-administrativo m-0 min-w-0 p-4 sm:p-6">
          <legend class="sr-only">Logística</legend>
          <h2 class="titulo-secao-administrativa mb-3">Peso e dimensões para frete</h2>
          <CamposLogistica v-model="rascunho.logistica" :erro="erros.logistica"
            mensagem="Produto sem configuração logística completa. Preencha o peso e as três dimensões de uma unidade." />
        </fieldset>

        <fieldset v-if="!variacoes.length" class="painel-administrativo m-0 min-w-0 p-4 sm:p-6">
          <legend class="sr-only">Estoque por tamanho</legend>
          <h2 class="titulo-secao-administrativa">Estoque por tamanho</h2>
          <p class="mt-1 mb-4 text-sm texto-suave">Selecione os tamanhos oferecidos e informe as quantidades.</p>
          <p v-if="erros.estoque" id="produto-erro-estoque" class="erro-campo-administrativo mb-3" role="alert">{{
            erros.estoque }}</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div v-for="tamanho in tamanhos" :key="tamanho" class="linha-estoque">
              <label class="flex items-center gap-2 text-sm">
                <input v-model="tamanhosOfertados" type="checkbox" :value="tamanho"
                  :aria-describedby="idErro('estoque')" />
                {{ tamanho }}
              </label>
              <input v-model.number="quantidades[tamanho]" type="number" min="0" max="999999" step="1"
                :disabled="!tamanhosOfertados.includes(tamanho)" :aria-label="'Estoque no tamanho ' + tamanho"
                :aria-invalid="Boolean(erros['estoque-' + tamanho])" :aria-describedby="idErro('estoque-' + tamanho)"
                class="campo-formulario campo-estoque" />
              <p v-if="erros['estoque-' + tamanho]" :id="idErro('estoque-' + tamanho)"
                class="erro-campo-administrativo col-span-2">
                {{ erros['estoque-' + tamanho] }}
              </p>
            </div>
          </div>
        </fieldset>
        <VariacoesProdutoAdministrativo v-model="variacoes" :erro="erros.variacoes" :desabilitado="salvando" />
      </div>

      <div class="grid gap-5 content-start">
        <ImagensProdutoAdministrativo v-model="fotos" :erro="erros.imagens" :desabilitado="salvando"
          @processando="preparandoImagens = $event" @erro="definirErroImagem" />

        <section class="painel-administrativo p-4 sm:p-6">
          <h2 class="titulo-secao-administrativa mb-3">Publicação</h2>
          <label>
            <span class="rotulo-administrativo">Status</span>
            <select v-model="rascunho.ativo" class="campo-formulario w-full">
              <option :value="true">Ativo</option>
              <option :value="false">Inativo</option>
            </select>
          </label>
          <label class="flex items-center gap-2 mt-3 text-sm">
            <input v-model="rascunho.publicado" type="checkbox" /> Publicar na loja
          </label>
          <label class="flex items-center gap-2 mt-2 text-sm">
            <input v-model="rascunho.destaque" type="checkbox" /> Exibir na vitrine inicial
          </label>
        </section>

        <p v-if="erros.formulario" class="erro-campo-administrativo" role="alert">{{ erros.formulario }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="submit" class="botao flex-1" :disabled="salvando || preparandoImagens">{{ editando ? 'Salvar alterações' : 'Cadastrar produto' }}</button>
          <router-link :to="{ name: 'produtos-administrativos' }" class="botao botao--contorno">Cancelar</router-link>
        </div>
      </div>
    </form>
  </section>
</template>

<script>
import ImagensProdutoAdministrativo from '../componentes/ImagensProdutoAdministrativo.vue'
import VariacoesProdutoAdministrativo from '../componentes/VariacoesProdutoAdministrativo.vue'
import CamposLogistica from '../componentes/CamposLogistica.vue'
import { TAMANHOS_PRODUTO } from '../utilitarios/produtos'
import { validarProduto } from '../utilitarios/validacao-produto'

const CAMPOS_TEXTO = [
  { chave: 'nome', rotulo: 'Nome do produto', limite: 100, larguraDupla: true },
  { chave: 'sku', rotulo: 'Código do produto (SKU)', limite: 40 },
  { chave: 'preco', rotulo: 'Preço (R$)', limite: 14, modo: 'decimal' },
  { chave: 'precoOriginal', rotulo: 'Preço original (opcional)', limite: 14, modo: 'decimal', opcional: true },
  { chave: 'cor', rotulo: 'Cor', limite: 60 },
]

export default {
  name: 'TelaFormularioProdutoAdministrativo',
  props: { registro: { type: Object, default: null } },
  components: { CamposLogistica, ImagensProdutoAdministrativo, VariacoesProdutoAdministrativo },
  data() {
    const produto = this.$store.state.simulacao ? this.$store.getters['produtos/administrativoPorId'](this.$route.params.id) : this.registro
    const estoque = produto ? { ...produto.estoque } : {}
    return {
      camposTexto: CAMPOS_TEXTO, tamanhos: TAMANHOS_PRODUTO,
      variacoes: produto && produto.variacoes ? produto.variacoes.map((item) => ({ ...item })) : [],
      variacoesOriginais: produto && produto.variacoes || [],
      estoqueOriginal: estoque, tamanhosOfertados: Object.keys(estoque), preparandoImagens: false, salvando: false, erros: {},
      quantidades: Object.fromEntries(TAMANHOS_PRODUTO.map((tamanho) => [tamanho, estoque[tamanho] || 0])),
      fotos: produto ? [produto.imagem, ...produto.imagens] : [],
      rascunho: {
        nome: produto ? produto.nome : '',
        logistica: produto && produto.logistica || null,
        sku: produto ? produto.sku : '',
        categoria: produto ? produto.categoria : '',
        descricao: produto ? produto.descricao : '',
        caracteristicas: produto ? produto.caracteristicas.join('\n') : '',
        cor: produto ? produto.cor : '',
        precoOriginal: produto && produto.precoOriginal != null ? String(produto.precoOriginal).replace('.', ',') : '',
        preco: produto ? String(produto.preco).replace('.', ',') : '',
        ativo: produto ? produto.ativo : true,
        publicado: produto ? produto.publicado !== false : true,
        destaque: produto ? produto.destaque : false,
      },
    }
  },
  computed: {
    categorias() {
      const disponiveis = this.$store.state.produtos.categorias.filter((item) => item.ativo !== false)
      const atual = this.produto && this.produto.categoria
      if (!atual || disponiveis.some(({ id }) => id === atual)) return disponiveis
      const anterior = this.$store.state.produtos.categorias.find(({ id }) => id === atual)
      return [...disponiveis, { id: atual, rotulo: ((anterior && anterior.rotulo) || this.produto.rotuloCategoria || atual) + ' (inativa)' }]
    },
    erroCategorias() { return this.$store.state.produtos.erroCategorias },
    editando() { return this.$route.name === 'editar-produto' },
    produto() { return this.$store.state.simulacao ? this.$store.getters['produtos/administrativoPorId'](this.$route.params.id) : this.registro },
  },
  created() { this.$store.dispatch('produtos/carregarCategorias') },
  methods: {
    idErro(campo) { return this.erros[campo] ? 'produto-erro-' + campo : null },
    definirErroImagem(mensagem) {
      if (mensagem) this.$set(this.erros, 'imagens', mensagem)
      else this.$delete(this.erros, 'imagens')
    },
    exibirErros(erros) {
      this.erros = erros
      this.$nextTick(() => {
        const formulario = this.$refs.formulario
        const invalido = formulario && formulario.querySelector('[aria-invalid="true"], input[aria-describedby="produto-erro-estoque"]')
        if (invalido) invalido.focus()
      })
    },
    async enviarFormulario() {
      if (this.salvando || this.preparandoImagens || (this.editando && !this.produto)) return
      const { preco, precoOriginal, caracteristicas, ...detalhes } = this.rascunho
      const [imagem, ...imagens] = this.fotos
      const produto = {
        id: this.produto ? this.produto.id : undefined,
        estoqueVersao: this.produto ? this.produto.estoqueVersao : undefined,
        ...detalhes,
        preco: /^\d+(?:[.,]\d{1,2})?$/.test(preco) ? Number(preco.replace(',', '.')) : NaN,
        precoOriginal: precoOriginal ? Number(precoOriginal.replace(',', '.')) : null,
        variacoes: this.variacoes.map((item) => ({ ...item, cor: item.cor.trim() })),
        estoque: this.variacoes.length ? {} : Object.fromEntries(this.tamanhosOfertados.map((tamanho) => [tamanho, this.quantidades[tamanho]])),
        caracteristicas: caracteristicas.split('\n').map((caracteristica) => caracteristica.trim()).filter(Boolean),
        imagem,
        imagens,
        textoAlternativoImagem: this.produto && this.produto.imagem === imagem ? this.produto.textoAlternativoImagem : detalhes.nome,
      }
      const erros = validarProduto(produto, this.categorias)
      if (Object.keys(erros).length) {
        this.exibirErros(erros)
        return
      }

      this.erros = {}
      this.salvando = true
      const caminho = this.$route.path
      try {
        await this.$store.dispatch('produtos/salvar', {
          produto,
          estoqueOriginal: this.editando ? this.estoqueOriginal : undefined,
          variacoesOriginais: this.editando ? this.variacoesOriginais : undefined,
        })
        if (this.$route.path === caminho) {
          await this.$router.push({ name: 'produtos-administrativos', query: { salvo: this.editando ? 'edicao' : 'novo' } })
        }
      } catch (erro) {
        this.exibirErros(erro.campos || { formulario: erro.message })
      } finally {
        this.salvando = false
      }
    },
  },
}
</script>

<style scoped>
textarea {
  font-family: inherit;
  resize: vertical;
}

.linha-estoque {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr 90px;
  gap: 6px 10px;
  padding: 6px 10px;
  border: 1px solid var(--divisoria-administrativa);
}

.linha-estoque input[type="checkbox"] {
  accent-color: #151515;
}

.campo-estoque {
  width: 100%;
  min-height: 36px;
  font-size: 14px;
}

.campo-estoque:disabled {
  background: #f6f6f5;
  color: #696969;
}

button:disabled {
  opacity: 0.55;
}
</style>
