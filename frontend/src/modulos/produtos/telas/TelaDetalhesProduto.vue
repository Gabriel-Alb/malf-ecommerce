<template>
  <div class="recipiente pt-4 pb-14 sm:pb-16">
    <div class="conteudo-produto mx-auto">
      <nav aria-label="Você está em" class="flex flex-wrap items-center gap-x-2 gap-y-1 mb-4 text-xs texto-suave">
        <router-link :to="{ name: 'produtos' }" class="hover:underline">Produtos</router-link>
        <template v-if="produto">
          <span aria-hidden="true">/</span>
          <span aria-current="page" class="text-black">{{ produto.nome }}</span>
        </template>
      </nav>

      <p v-if="carregandoCatalogo" class="py-14 text-sm texto-suave" role="status">Carregando produto…</p>
      <div v-else-if="erroCatalogo" class="py-14 text-sm">
        <p role="alert">{{ erroCatalogo }}</p>
        <button type="button" class="botao botao--contorno botao--compacto mt-3" @click="recarregarCatalogo">Tentar
          novamente</button>
      </div>
      <div v-else-if="produto" class="estrutura-produto grid items-start gap-6">
        <div class="galeria grid gap-3 sm:gap-4">
          <div class="moldura-galeria relative overflow-hidden superficie">
            <img :src="imagemSelecionada"
              :alt="mostrarDetalhe ? 'Detalhe de ' + produto.textoAlternativoImagem : produto.textoAlternativoImagem"
              width="1122" height="1402" class="foto-galeria absolute inset-0 w-full h-full object-cover"
              :class="{ 'detalhe-foto-galeria': mostrarDetalhe }" />
          </div>
          <div class="opcoes-galeria flex flex-wrap gap-3" role="group" aria-label="Visualizações do produto">
            <button v-for="(vista, indice) in vistas" :key="indice" type="button"
              class="opcao-galeria p-0 bg-transparent border-0 text-left text-xs leading-tight"
              :aria-pressed="vistaSelecionada === indice" @click="vistaSelecionada = indice">
              <span class="miniatura-galeria relative block overflow-hidden superficie"
                :class="{ 'miniatura-galeria-ativa': vistaSelecionada === indice }">
                <img :src="vista.imagem" alt="" width="1122" height="1402"
                  class="absolute inset-0 w-full h-full object-cover"
                  :class="{ 'detalhe-foto-galeria': indice === 1 }" />
              </span>
              <span class="block mt-1">{{ vista.rotulo }}</span>
            </button>
          </div>
        </div>

        <div class="informacoes-produto min-w-0">
          <h1 class="titulo-produto font-medium">{{ produto.nome }}</h1>
          <p class="mt-1 text-base tabular-nums">
            <s v-if="precoOriginalFormatado" class="texto-suave mr-2">{{ precoOriginalFormatado }}</s>{{ precoFormatado
            }}
          </p>

          <form class="mt-4" @submit.prevent="adicionarAoCarrinho">
            <fieldset class="m-0 p-0 border-0 min-w-0">
              <legend class="mb-2 text-sm font-medium">Tamanho</legend>
              <label v-if="cores.length" class="block mb-3 text-sm">Cor
                <select v-model="corSelecionada" class="campo-formulario ml-2" :disabled="adicionando"
                  @change="tamanhoSelecionado = ''">
                  <option v-for="cor in cores" :key="cor" :value="cor">{{ cor }}</option>
                </select>
              </label>
              <div class="flex flex-wrap gap-2">
                <label v-for="tamanho in tamanhosOfertados" :key="tamanho" class="relative"
                  :class="estoqueSelecionado[tamanho] ? 'cursor-pointer' : 'opacity-50'"
                  :title="estoqueSelecionado[tamanho] ? null : 'Tamanho esgotado'">
                  <input v-model="tamanhoSelecionado" type="radio" name="tamanho" :value="tamanho" required
                    class="sr-only" :disabled="adicionando || !estoqueSelecionado[tamanho]"
                    :aria-label="estoqueSelecionado[tamanho] ? tamanho : tamanho + ' esgotado'"
                    @change="limparConfirmacao" />
                  <span
                    class="opcao-tamanho flex items-center justify-center w-10 h-10 border border-solid text-sm transition-colors duration-200"
                    :class="tamanhoSelecionado === tamanho ? 'border-black bg-black text-white' : 'borda-suave hover:border-black'">
                    {{ tamanho }}
                  </span>
                </label>
              </div>
            </fieldset>

            <p v-if="esgotado" class="mt-2 text-xs texto-suave" role="status">Produto esgotado.</p>
            <button type="submit" class="botao w-full mt-3" :disabled="esgotado || adicionando">
              {{ adicionando ? 'Adicionando…' : 'Adicionar ao carrinho' }}
            </button>
            <div
              class="mensagem-carrinho flex flex-wrap justify-between items-baseline gap-x-2 mt-1 text-xs texto-suave">
              <p role="status">{{ confirmacao }}</p>
              <router-link v-if="adicionado" :to="{ name: 'carrinho' }" class="underline">Ver carrinho</router-link>
            </div>
          </form>

          <div class="mt-3 pt-3 border-0 border-t border-solid borda-suave">
            <h2 class="text-sm font-medium">Sobre a peça</h2>
            <p class="mt-1 text-sm leading-snug texto-suave">{{ produto.descricao }}</p>
            <p v-if="produto.cor" class="mt-2 text-xs texto-suave">Cor {{ produto.cor }}</p>
            <ul class="mt-2 mb-0 pl-4 list-disc text-xs leading-relaxed texto-suave">
              <li v-for="caracteristica in produto.caracteristicas" :key="caracteristica">{{ caracteristica }}</li>
            </ul>
          </div>

          <CalculadoraFrete
            :key="String(produto.id) + (variacaoSelecionada ? variacaoSelecionada.id : tamanhoSelecionado)"
            :produto-id="produto.id" :tamanho="tamanhoSelecionado || ''"
            :variacao-id="variacaoSelecionada && variacaoSelecionada.id || null" :cotacao="cotacaoProduto"
            class="mt-3 pt-3 border-0 border-t border-solid borda-suave" @alterar="cotacaoProduto = $event" />
        </div>
      </div>

      <div v-else class="py-14">
        <h1 class="titulo-pagina">Produto indisponível</h1>
        <router-link :to="{ name: 'produtos' }" class="link-textual mt-5"><span>Voltar ao catálogo</span></router-link>
      </div>

      <section v-if="produtosSugeridos.length"
        class="mt-10 pt-6 sm:mt-12 sm:pt-8 border-0 border-t border-solid borda-suave"
        aria-labelledby="titulo-produtos-sugeridos">
        <h2 id="titulo-produtos-sugeridos" class="titulo-secao mb-5">Você também pode gostar</h2>
        <GradeProdutos :produtos="produtosSugeridos" />
      </section>
    </div>
  </div>
</template>

<script>
import CalculadoraFrete from '@/modulos/frete/componentes/CalculadoraFrete.vue'
import GradeProdutos from '../componentes/GradeProdutos.vue'
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { TAMANHOS_PRODUTO, somarEstoque } from '../utilitarios/produtos'

export default {
  name: 'TelaDetalhesProduto',
  components: { GradeProdutos, CalculadoraFrete },
  data() {
    return {
      vistaSelecionada: 0,
      adicionado: false,
      tamanhoSelecionado: '',
      corSelecionada: '',
      produtoConsultado: null,
      carregandoCatalogo: true,
      erroCatalogo: '',
      controleProduto: null,
      cotacaoProduto: null,
      confirmacao: '',
      adicionando: false,
      solicitacaoCarrinho: 0,
    }
  },
  computed: {
    produtosAtivos() { return this.$store.getters['produtos/ativos'] },
    produto() { return this.produtoConsultado },
    cores() { return [...new Set(this.produto.variacoes.map((variacao) => variacao.cor))] },
    estoqueSelecionado() {
      if (!this.cores.length) return this.produto.estoque
      return Object.fromEntries(this.produto.variacoes.filter((variacao) => variacao.cor === this.corSelecionada)
        .map((variacao) => [variacao.tamanho, variacao.estoque]))
    },
    variacaoSelecionada() {
      return this.produto.variacoes.find((variacao) =>
        variacao.cor === this.corSelecionada && variacao.tamanho === this.tamanhoSelecionado)
    },
    tituloPagina() {
      return (this.produto ? this.produto.nome : 'Produto indisponível') + ' — MALF'
    },
    tamanhosOfertados() { return TAMANHOS_PRODUTO.filter((tamanho) => tamanho in this.estoqueSelecionado) },
    esgotado() { return somarEstoque(this.produto) === 0 },
    vistas() {
      const imagem = this.produto.imagem
      return [
        { rotulo: 'Vista inteira', imagem },
        { rotulo: 'Detalhe', imagem },
        ...this.produto.imagens.map((adicional, indice) => ({ rotulo: 'Foto ' + (indice + 2), imagem: adicional })),
      ]
    },
    imagemSelecionada() { return (this.vistas[this.vistaSelecionada] || this.vistas[0]).imagem },
    mostrarDetalhe() { return this.vistaSelecionada === 1 },
    precoFormatado() {
      return formatarPreco(this.variacaoSelecionada && this.variacaoSelecionada.preco != null ? this.variacaoSelecionada.preco : this.produto.preco)
    },
    precoOriginalFormatado() {
      return this.produto.precoOriginal != null && (!this.variacaoSelecionada || this.variacaoSelecionada.preco == null)
        ? formatarPreco(this.produto.precoOriginal) : ''
    },
    produtosSugeridos() {
      if (!this.produto) return []

      const outrosProdutos = this.produtosAtivos.filter(({ id }) => String(id) !== String(this.produto.id))
      const categoria = this.produto.categoria
      return [
        ...outrosProdutos.filter((produto) => produto.categoria === categoria),
        ...outrosProdutos.filter((produto) => produto.categoria !== categoria),
      ].slice(0, 4)
    },
  },
  watch: {
    tamanhoSelecionado() { this.cotacaoProduto = null },
    corSelecionada() { this.cotacaoProduto = null },
    tituloPagina: {
      immediate: true,
      handler(titulo) {
        if (this.$route.name === 'produto') document.title = titulo
      },
    },
    '$route.params.id': {
      immediate: true, handler() {
        this.solicitacaoCarrinho += 1
        this.adicionando = false
        this.vistaSelecionada = 0
        this.cotacaoProduto = null
        this.tamanhoSelecionado = ''
        this.limparConfirmacao()
        this.recarregarCatalogo()
      }
    },
  },
  created() { if (!this.$store.state.simulacao) this.$store.dispatch('produtos/carregarVitrine') },
  beforeDestroy() {
    this.solicitacaoCarrinho += 1
    if (this.controleProduto) this.controleProduto.abort()
  },
  methods: {
    async recarregarCatalogo() {
      if (this.controleProduto) this.controleProduto.abort()
      const controle = new AbortController()
      this.controleProduto = controle
      this.produtoConsultado = null
      this.carregandoCatalogo = true
      this.erroCatalogo = ''
      try {
        const produto = await this.$store.dispatch('produtos/consultar', { id: this.$route.params.id, sinal: controle.signal })
        if (controle.signal.aborted) return
        this.produtoConsultado = produto
        this.corSelecionada = produto && produto.variacoes.length ? produto.variacoes[0].cor : ''
      } catch (erro) {
        if (!controle.signal.aborted && erro.estadoHttp !== 404) this.erroCatalogo = erro.message
      } finally {
        if (!controle.signal.aborted) this.carregandoCatalogo = false
      }
    },
    limparConfirmacao() {
      this.confirmacao = ''
      this.adicionado = false
    },
    async adicionarAoCarrinho() {
      if (!this.tamanhoSelecionado || this.adicionando) return

      const solicitacao = ++this.solicitacaoCarrinho
      this.limparConfirmacao()
      this.adicionando = true
      try {
        await this.$store.dispatch('carrinho/adicionarItem', { produtoId: this.produto.id, tamanho: this.tamanhoSelecionado, variacaoId: this.variacaoSelecionada ? this.variacaoSelecionada.id : undefined })
        if (solicitacao !== this.solicitacaoCarrinho) return
        this.confirmacao = 'Adicionado ao carrinho.'
        this.adicionado = true
      } catch (erro) {
        if (solicitacao === this.solicitacaoCarrinho) this.confirmacao = erro.message
      } finally {
        if (solicitacao === this.solicitacaoCarrinho) this.adicionando = false
      }
    },
  },
}
</script>

<style scoped>
.conteudo-produto {
  max-width: 984px;
}

.informacoes-produto {
  max-width: 420px;
}

.moldura-galeria::before {
  content: '';
  display: block;
  padding-bottom: 125%;
}

.miniatura-galeria {
  padding-bottom: 125%;
}

.detalhe-foto-galeria {
  transform: scale(1.7);
  transform-origin: 50% 37%;
}

.opcao-galeria {
  width: 58px;
}

.miniatura-galeria-ativa::after {
  content: '';
  position: absolute;
  inset: 0;
  border: 1px solid var(--cor-preta);
}

.titulo-produto {
  font-size: clamp(25px, 2.6vw, 34px);
  line-height: 1.12;
  letter-spacing: -0.04em;
}

input:focus-visible+.opcao-tamanho {
  outline: 2px solid var(--cor-preta);
  outline-offset: 3px;
}


.botao:disabled {
  opacity: 0.45;
  cursor: default;
}

.mensagem-carrinho {
  min-height: 18px;
}

@media (prefers-reduced-motion: no-preference) {
  .foto-galeria {
    transition: transform 250ms ease-out;
  }
}

@media (max-width: 767px) {
  .informacoes-produto {
    max-width: none;
  }
}

@media (min-width: 768px) {
  .estrutura-produto {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: clamp(24px, 4vw, 48px);
  }
}

@media (min-width: 1024px) {
  .conteudo-produto {
    --largura-galeria: clamp(360px, calc(80vh - 52px), 536px);
    max-width: calc(var(--largura-galeria) + 448px);
  }

  .estrutura-produto {
    grid-template-columns: minmax(0, var(--largura-galeria)) minmax(0, 1fr);
  }

  .galeria {
    grid-template-columns: 58px minmax(0, 1fr);
  }

  .moldura-galeria {
    grid-column: 2;
    grid-row: 1;
  }

  .opcoes-galeria {
    grid-column: 1;
    grid-row: 1;
    flex-direction: column;
  }
}
</style>
