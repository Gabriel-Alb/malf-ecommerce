<template>
  <section class="recipiente pt-6 pb-14 sm:pt-8 sm:pb-16">
    <div class="conteudo-estreito mx-auto">
      <router-link :to="{ name: 'produtos' }" class="link-textual">
        <IconeSeta class="seta-voltar-carrinho" />
        <span>Continuar comprando</span>
      </router-link>

      <div class="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1 sm:mt-6">
        <h1 class="titulo-pagina">Carrinho</h1>
        <p v-if="quantidadeItens" class="text-sm texto-suave" aria-live="polite">
          {{ quantidadeItens }} {{ quantidadeItens === 1 ? 'item' : 'itens' }}
        </p>
      </div>

      <ul v-if="avisos.length" class="mt-3 space-y-1 text-sm texto-suave" role="status">
        <li v-for="aviso in avisos" :key="aviso">{{ aviso }}</li>
      </ul>
      <p v-if="avisoSessao" class="mt-3 text-sm" role="alert">
        {{ avisoSessao }}
        <button v-if="sessao" type="button" class="link-textual" @click="sincronizar">Sincronizar carrinho</button>
      </p>
      <p v-if="erroCarrinho" class="mt-3 text-sm text-red-800" role="alert">{{ erroCarrinho }}</p>
      <p v-if="carregandoCatalogo" class="mt-6 text-sm texto-suave" role="status">Carregando carrinho…</p>
      <div v-else-if="erroCatalogo" class="mt-6 text-sm">
        <p role="alert">{{ erroCatalogo }}</p>
        <button type="button" class="botao botao--contorno botao--compacto mt-3" @click="recarregarCatalogo">Tentar
          novamente</button>
      </div>
      <div v-else-if="itensCarrinho.length" class="grid gap-8 mt-6 lg:grid-cols-5 lg:gap-10">
        <ul class="m-0 p-0 list-none border-0 border-t border-solid borda-suave lg:col-span-3"
          aria-label="Produtos no carrinho">
          <li v-for="item in itensCarrinho"
            :key="item.linhaId || [item.produto.id, item.tamanho, item.variacaoId].join('-')"
            class="flex items-start gap-4 py-4 border-0 border-b border-solid borda-suave sm:gap-5">
            <router-link v-if="item.produto.imagem" :to="{ name: 'produto', params: { id: item.produto.id } }"
              :aria-label="item.produto.nome" class="block w-20 flex-shrink-0 superficie sm:w-24">
              <img :src="item.produto.imagem" alt="" width="1122" height="1402" class="w-full h-auto" />
            </router-link>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div>
                  <h2 class="text-base font-medium leading-snug">
                    <router-link v-if="item.produto.ativo" :to="{ name: 'produto', params: { id: item.produto.id } }"
                      class="hover:underline">{{ item.produto.nome }}</router-link>
                    <span v-else>{{ item.produto.nome }}</span>
                  </h2>
                  <p class="mt-1 text-sm texto-suave">Tamanho {{ item.tamanho }}<span v-if="item.cor"> · {{ item.cor
                      }}</span></p>
                  <p v-if="!item.disponivel" class="mt-1 text-xs text-red-800">Tamanho indisponível</p>
                  <p v-else-if="item.quantidade > item.disponivel" class="mt-1 text-xs text-red-800">
                    Ajuste a quantidade para {{ item.disponivel }}.
                  </p>
                </div>
                <div class="text-sm tabular-nums">
                  <p>{{ formatarPreco(item.subtotal == null ? precoUnitario(item) * item.quantidade : item.subtotal) }}
                  </p>
                  <p v-if="item.quantidade > 1" class="text-xs texto-suave">
                    {{ formatarPreco(precoUnitario(item)) }} por peça
                  </p>
                </div>
              </div>

              <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                <div class="flex items-center border border-solid borda-suave" role="group"
                  :aria-label="'Quantidade de ' + item.produto.nome + ', tamanho ' + item.tamanho">
                  <button type="button" class="h-9 w-9 border-0 bg-transparent text-lg botao-quantidade"
                    :aria-label="'Diminuir quantidade de ' + item.produto.nome + ', tamanho ' + item.tamanho"
                    :disabled="atualizando || item.quantidade === 1 || !item.disponivel"
                    @click="alterarQuantidade(item, Math.min(item.disponivel, item.quantidade - 1))">−</button>
                  <span class="min-w-0 px-2 text-center text-sm" aria-live="polite">{{ item.quantidade }}</span>
                  <button type="button" class="h-9 w-9 border-0 bg-transparent text-lg botao-quantidade"
                    :aria-label="'Aumentar quantidade de ' + item.produto.nome + ', tamanho ' + item.tamanho"
                    :disabled="atualizando || item.quantidade >= item.disponivel"
                    @click="alterarQuantidade(item, item.quantidade + 1)">+</button>
                </div>

                <button type="button"
                  class="remover-do-carrinho border-0 bg-transparent p-0 text-xs underline texto-suave"
                  :aria-label="'Remover ' + item.produto.nome + ', tamanho ' + item.tamanho" :disabled="atualizando"
                  @click="removerItem(item)">Remover</button>
              </div>
            </div>
          </li>
          <li class="pt-4">
            <button type="button" class="remover-do-carrinho border-0 bg-transparent p-0 text-sm underline texto-suave"
              :disabled="atualizando" @click="atualizarItem('carrinho/esvaziar')">Esvaziar carrinho</button>
          </li>
        </ul>

        <div class="min-w-0 pt-4 border-0 border-t border-solid borda-suave lg:col-span-2">
          <p v-if="erroEnderecos" class="mb-2 text-sm" role="alert">{{ erroEnderecos }}
            <button type="button" class="link-textual" @click="carregarEnderecos">Tentar novamente</button>
          </p>
          <CalculadoraFrete :cotacao="frete" :enderecos="enderecos" :contexto="contextoFrete"
            :desabilitado="atualizando" selecionavel @alterar="definirFrete" />
          <form class="mt-6" @submit.prevent="alterarCupom">
            <label v-if="!cupom" for="carrinho-cupom" class="block text-sm font-medium">Cupom</label>
            <div class="mt-1 flex flex-wrap items-center gap-2">
              <p v-if="cupom" class="min-w-0 break-words text-sm" role="status">Cupom {{ cupom }} aplicado.</p>
              <input v-else id="carrinho-cupom" v-model.trim="codigoCupom" class="campo-formulario" maxlength="48"
                :disabled="atualizando" :placeholder="$store.state.simulacao ? 'MALF10' : ''" />
              <button type="submit" class="botao botao--contorno botao--compacto"
                :disabled="atualizando || (!cupom && !codigoCupom)">
                {{ cupom ? 'Remover cupom' : 'Aplicar cupom' }}
              </button>
            </div>
            <p v-if="erroCupom" class="mt-2 text-sm" role="alert">{{ erroCupom }}</p>
          </form>
          <router-link v-if="!sessao && !$store.state.simulacao"
            :to="{ name: 'entrar', query: { destino: '/carrinho' } }" class="link-textual mt-5 text-sm">Entrar para
            salvar na sua conta</router-link>
          <ResumoPedido class="mt-6" :itens="itensCarrinho" :modalidade-frete="opcaoSelecionada" :subtotal="subtotal"
            :desconto="desconto" :total="total">
            <p v-if="temItensIndisponiveis" class="mt-4 text-xs text-red-800" role="status">
              Ajuste ou remova os itens indisponíveis para finalizar a compra.
            </p>
            <router-link v-else :to="{ name: 'finalizacao' }" class="botao w-full mt-5">Finalizar compra</router-link>
          </ResumoPedido>
        </div>
      </div>

      <div v-else class="superficie mt-8 px-6 py-10 sm:p-12">
        <h2 class="text-lg font-medium">Seu carrinho está vazio.</h2>
        <p class="mt-2 text-sm texto-suave">Explore as peças da nossa coleção.</p>
        <router-link :to="{ name: 'produtos' }" class="botao mt-5">
          Ver produtos
          <IconeSeta />
        </router-link>
      </div>
    </div>
  </section>
</template>

<script>
import ResumoPedido from '../componentes/ResumoPedido.vue'
import CalculadoraFrete from '@/modulos/frete/componentes/CalculadoraFrete.vue'
import IconeSeta from '@/compartilhado/componentes/IconeSeta.vue'
import { assinaturaComposicaoFrete } from '@/modulos/frete/utilitarios/frete'
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'

export default {
  name: 'TelaCarrinho',
  components: { ResumoPedido, CalculadoraFrete, IconeSeta },
  data() {
    return { erroCarrinho: '', erroCupom: '', codigoCupom: '', atualizando: false, erroEnderecos: '' }
  },
  computed: {
    carregandoCatalogo() { return this.$store.state.carrinho.carregando && !this.itensCarrinho.length || this.$store.state.produtos.carregando && this.$store.state.simulacao },
    erroCatalogo() { return this.$store.state.simulacao ? this.$store.state.produtos.erro : this.$store.state.carrinho.erro && !this.itensCarrinho.length ? this.$store.state.carrinho.erro : '' },
    sessao() { return this.$store.state.autenticacao.sessao },
    avisoSessao() { return this.$store.state.autenticacao.aviso },
    avisos() { return this.$store.getters['carrinho/avisos'] },
    frete() { return this.$store.state.fretes.cotacao },
    enderecos() { return this.sessao ? this.$store.state.usuarios.enderecos : [] },
    contextoFrete() {
      return JSON.stringify([this.sessao && this.sessao.id, assinaturaComposicaoFrete(this.itensCarrinho)])
    },
    itensCarrinho() { return this.$store.getters['carrinho/itens'] },
    quantidadeItens() { return this.$store.getters['carrinho/quantidadeItens'] },
    opcaoSelecionada() { return this.$store.getters['carrinho/modalidadeFrete'] },
    cupom() { return this.$store.getters['carrinho/cupom'] },
    desconto() { return this.$store.getters['carrinho/desconto'] },
    subtotal() { return this.$store.getters['carrinho/subtotal'] },
    total() { return this.$store.getters['carrinho/total'] },
    temItensIndisponiveis() { return this.itensCarrinho.some((item) => item.quantidade > item.disponivel) },
  },
  watch: {
    sessao: { immediate: true, handler() { this.carregarEnderecos() } },
  },
  created() {
    if (!this.$store.state.simulacao && this.$store.state.carrinho.dadosApi) this.recarregarCatalogo()
  },
  methods: {
    formatarPreco,
    precoUnitario(item) { return item.preco == null ? item.produto.preco : item.preco },
    sincronizar() { return this.atualizarItem('autenticacao/sincronizarCarrinho') },
    recarregarCatalogo() { return this.$store.dispatch(this.$store.state.simulacao ? 'produtos/carregar' : 'carrinho/carregar').catch(() => { }) },
    definirFrete(cotacao) { this.$store.dispatch('fretes/guardarCotacao', cotacao) },
    async carregarEnderecos() {
      this.erroEnderecos = ''
      const sessao = this.sessao
      if (!sessao) return
      try { await this.$store.dispatch('usuarios/listarEnderecos') } catch (erro) {
        if (this.sessao === sessao) this.erroEnderecos = erro.message
      }
    },
    alterarQuantidade({ produto, tamanho, variacaoId, linhaId }, quantidade) {
      return this.atualizarItem('carrinho/definirQuantidade', { produtoId: produto.id, tamanho, variacaoId, linhaId, quantidade })
    },
    removerItem({ produto, tamanho, variacaoId, linhaId }) {
      return this.atualizarItem('carrinho/removerItem', { produtoId: produto.id, tamanho, variacaoId, linhaId })
    },
    async alterarCupom() {
      if (this.atualizando) return
      this.atualizando = true
      this.erroCupom = ''
      try {
        await this.$store.dispatch(this.cupom ? 'carrinho/removerCupom' : 'carrinho/aplicarCupom', this.codigoCupom)
        this.codigoCupom = ''
      } catch (erro) {
        this.erroCupom = erro.message
      } finally {
        this.atualizando = false
      }
    },
    async atualizarItem(acao, dados) {
      if (this.atualizando) return
      this.atualizando = true
      this.erroCarrinho = ''
      try {
        await this.$store.dispatch(acao, dados)
      } catch (erro) {
        this.erroCarrinho = erro.message
        if (erro.codigo === 'estoque-alterado') await this.recarregarCatalogo()
      } finally {
        this.atualizando = false
      }
    },
  },
}
</script>

<style scoped>
.seta-voltar-carrinho {
  transform: rotate(180deg);
}

.botao-quantidade:hover {
  background: var(--cor-clara);
}

.remover-do-carrinho {
  text-underline-offset: 3px;
}

button:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>
