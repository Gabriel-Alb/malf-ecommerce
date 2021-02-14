<template>
  <header class="sticky top-0 z-50 bg-white border-0 border-b border-solid borda-suave">
    <div class="recipiente grid grid-cols-3 items-center h-16">
      <router-link to="/" aria-label="MALF — Início" class="logotipo justify-self-start">
        MALF
      </router-link>

      <nav aria-label="Navegação principal" class="flex items-center justify-self-center space-x-5 sm:space-x-8">
        <router-link to="/"
          class="relative py-2 text-xs sm:text-sm border-0 border-b border-solid hover:border-black transition-colors"
          :class="$route.name === 'inicio' ? 'border-black' : 'border-transparent'">
          Início
        </router-link>

        <router-link to="/produtos"
          class="relative py-2 text-xs sm:text-sm border-0 border-b border-solid hover:border-black transition-colors"
          :class="['produtos', 'produto'].includes($route.name) ? 'border-black' : 'border-transparent'">
          Produtos
        </router-link>
      </nav>

      <div class="flex items-center justify-self-end sm:gap-2">
        <router-link v-if="!sessao" :to="{ name: 'entrar' }" class="acionador-conta" title="Entrar" aria-label="Entrar">
          <IconeNavegacao nome="conta" />
          <span class="hidden sm:inline">Entrar</span>
        </router-link>
        <details v-else ref="conta" class="relative" @keydown.esc.prevent="fecharConta(true)"
          @focusout="aoSairDoFocoDaConta">
          <summary class="acionador-conta list-none" title="Minha conta" aria-label="Minha conta">
            <IconeNavegacao nome="conta" />
            <span class="hidden sm:inline">Conta</span>
          </summary>
          <div class="painel-conta absolute top-full right-0 z-50 bg-white border border-solid borda-suave p-4">
            <p class="text-sm font-medium mb-3">{{ sessao.nome }}</p>
            <router-link v-if="sessao.perfil === 'administrador'" :to="{ name: 'visao-geral-administrativa' }"
              class="acao-conta" @click.native="fecharConta()">Área administrativa</router-link>
            <router-link :to="{ name: 'conta' }" class="acao-conta">Minha conta</router-link>
            <button type="button" class="acao-conta" :disabled="saindo" @click="encerrarSessao">Sair</button>
            <p v-if="erroConta" class="mt-2 text-xs text-red-800" role="alert">{{ erroConta }}</p>
          </div>
        </details>

        <details ref="carrinho" class="relative" @keydown.esc="fecharCarrinho" @focusout="aoSairDoFocoDoCarrinho">
          <summary :aria-label="rotuloCarrinho" title="Carrinho de compras"
            class="flex items-center justify-center w-11 h-11 list-none cursor-pointer">
            <svg width="25" height="28" viewBox="0 0 28 30" fill="none" aria-hidden="true">
              <path d="m6 9-2 18h20L22 9H6Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
              <path d="M10 12V7a4 4 0 0 1 8 0v5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </svg>
            <span v-if="quantidadeNoCarrinho" class="absolute right-0 top-1 min-w-max bg-black px-1 text-xs text-white"
              aria-hidden="true">{{ quantidadeNoCarrinho }}</span>
          </summary>

          <div
            class="painel-carrinho absolute top-full right-0 z-50 bg-white border border-solid borda-suave p-5 sm:p-6">
            <template v-if="quantidadeNoCarrinho">
              <h2 class="text-base font-medium">Carrinho</h2>
              <ul class="itens-carrinho list-none m-0 mt-4 p-0">
                <li v-for="item in itensCarrinho"
                  :key="item.linhaId || [item.produto.id, item.tamanho, item.variacaoId].join('-')"
                  class="flex items-start gap-3 py-3 border-0 border-t border-solid borda-suave">
                  <img v-if="item.produto.imagem" :src="item.produto.imagem" alt="" width="1122" height="1402"
                    class="w-12 h-auto flex-shrink-0" />
                  <div class="flex-1 min-w-0 text-sm">
                    <p class="font-medium leading-snug">{{ item.produto.nome }}</p>
                    <p class="mt-1 text-xs texto-suave">Tam. {{ item.tamanho }}<span v-if="item.cor"> · {{ item.cor
                        }}</span> · Qtd. {{ item.quantidade }}</p>
                    <p class="mt-1">{{ formatarPreco(item.subtotal == null ? (item.preco == null ? item.produto.preco :
                      item.preco) * item.quantidade : item.subtotal) }}</p>
                  </div>
                  <button type="button" class="bg-transparent border-0 p-0 text-xs underline"
                    :aria-label="'Remover ' + item.produto.nome + ', tamanho ' + item.tamanho" :disabled="removendo"
                    @click="removerItem(item)">Remover</button>
                </li>
              </ul>
              <p class="flex justify-between gap-3 border-0 border-t border-solid borda-suave pt-3 text-sm font-medium">
                <span>Subtotal</span>
                <span>{{ formatarPreco(subtotal) }}</span>
              </p>
              <router-link :to="{ name: 'carrinho' }" class="botao w-full mt-4" @click.native="fecharCarrinho">
                Ver carrinho
              </router-link>
            </template>

            <template v-else>
              <strong class="block text-sm font-medium">Seu carrinho está vazio.</strong>
              <p class="mt-2 mb-5 text-sm texto-suave">Explore as peças da nossa coleção.</p>
              <router-link to="/produtos" class="link-textual" @click.native="fecharCarrinho">
                <span>Ver produtos</span>
                <IconeSeta />
              </router-link>
            </template>

            <p v-if="erroCarrinho" class="mt-2 text-xs text-red-800" role="alert">{{ erroCarrinho }}</p>
            <small v-if="$store.state.simulacao" class="block mt-5 text-xs texto-suave">Loja demonstrativa.</small>
          </div>
        </details>
      </div>
    </div>
  </header>
</template>

<script>
import IconeSeta from '../componentes/IconeSeta.vue'
import IconeNavegacao from '../componentes/IconeNavegacao.vue'
import { formatarPreco } from '../utilitarios/formatacao'

export default {
  name: 'CabecalhoLoja',
  components: { IconeSeta, IconeNavegacao },
  data() {
    return { erroConta: '', erroCarrinho: '', saindo: false, removendo: false }
  },
  computed: {
    sessao() { return this.$store.state.autenticacao.sessao },
    itensCarrinho() { return this.$store.getters['carrinho/itens'] },
    quantidadeNoCarrinho() { return this.$store.getters['carrinho/quantidadeItens'] },
    subtotal() { return this.$store.getters['carrinho/subtotal'] },
    rotuloCarrinho() {
      const unidade = this.quantidadeNoCarrinho === 1 ? 'item' : 'itens'
      return 'Carrinho de compras, ' + this.quantidadeNoCarrinho + ' ' + unidade
    },
  },
  watch: {
    '$route.path'() {
      this.fecharCarrinho()
      this.fecharConta()
    },
  },
  methods: {
    formatarPreco,
    async encerrarSessao() {
      if (this.saindo) return
      this.saindo = true
      this.erroConta = ''
      try {
        await this.$store.dispatch('autenticacao/sair')
        this.fecharConta()
        this.$nextTick(() => {
          const acionador = this.$el.querySelector('.acionador-conta')
          if (acionador) acionador.focus()
        })
      } catch (erro) {
        this.erroConta = erro.message
      } finally {
        this.saindo = false
      }
    },
    fecharConta(restaurarFoco = false) {
      const conta = this.$refs.conta
      if (!conta) return
      conta.open = false
      if (restaurarFoco) conta.querySelector('summary').focus()
    },
    aoSairDoFocoDaConta(evento) {
      const conta = this.$refs.conta
      if (conta && !conta.contains(evento.relatedTarget)) this.fecharConta()
    },
    async removerItem({ produto, tamanho, variacaoId, linhaId }) {
      if (this.removendo) return
      this.removendo = true
      this.erroCarrinho = ''
      this.$refs.carrinho.querySelector('summary').focus()
      try {
        await this.$store.dispatch('carrinho/removerItem', { produtoId: produto.id, tamanho, variacaoId, linhaId })
      } catch (erro) {
        this.erroCarrinho = erro.message
      } finally {
        this.removendo = false
      }
    },
    fecharCarrinho(evento) {
      const carrinho = this.$refs.carrinho
      if (!carrinho) return
      carrinho.open = false

      if (evento && evento.key === 'Escape') {
        carrinho.querySelector('summary').focus()
      }
    },
    aoSairDoFocoDoCarrinho(evento) {
      const carrinho = this.$refs.carrinho
      if (carrinho && !carrinho.contains(evento.relatedTarget)) {
        this.fecharCarrinho()
      }
    },
  },
}
</script>

<style scoped>
summary::-webkit-details-marker {
  display: none;
}

.acionador-conta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 44px;
  min-height: 44px;
  font-size: 13px;
  cursor: pointer;
}

.painel-conta {
  width: 200px;
}

.acao-conta {
  display: block;
  width: 100%;
  background: transparent;
  border: 0;
  border-top: 1px solid var(--cor-borda);
  padding: 8px 0;
  text-align: left;
  font-size: 14px;
}

.acao-conta:hover {
  text-decoration: underline;
}

.painel-carrinho {
  width: min(340px, calc(100vw - 2 * var(--margem-lateral-pagina)));
}

.itens-carrinho {
  max-height: 45vh;
  overflow-y: auto;
}
</style>
