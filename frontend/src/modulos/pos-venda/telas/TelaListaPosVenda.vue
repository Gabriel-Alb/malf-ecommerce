<template>
  <section :class="{ 'recipiente pt-8 pb-14': !administrativo }">
    <router-link v-if="!administrativo" :to="{ name: 'conta' }" class="link-textual">Minha conta</router-link>
    <header :class="administrativo ? 'cabecalho-pagina-administrativa' : 'mt-4 mb-5'">
      <h1 class="titulo-pagina">Trocas e devoluções</h1>
    </header>

    <p v-if="simulacao" role="status">Trocas e devoluções estão disponíveis apenas na loja integrada à API.</p>
    <template v-else>
      <nav v-if="!administrativo" class="flex flex-wrap gap-3 mb-5 text-sm" aria-label="Trocas e devoluções">
        <router-link :to="{ name: 'meu-pos-venda' }" class="link-textual underline" exact>Minhas solicitações</router-link>
        <router-link :to="{ name: 'pedidos-elegiveis-pos-venda' }" class="link-textual underline" exact>Pedidos elegíveis</router-link>
      </nav>

      <section :class="{ 'painel-administrativo': administrativo }" :aria-label="elegiveis ? 'Pedidos elegíveis' : 'Solicitações de pós-venda'">
        <form v-if="administrativo" class="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3" @submit.prevent="filtrar">
          <label>
            <span class="rotulo-administrativo">Buscar solicitação</span>
            <input v-model.trim="filtros.busca" type="search" maxlength="160" class="campo-formulario w-full"
              placeholder="Pedido, cliente ou número da solicitação" />
          </label>
          <label>
            <span class="rotulo-administrativo">Situação</span>
            <select v-model="filtros.situacao" class="campo-formulario w-full">
              <option value="">Todas as situações</option>
              <option v-for="(rotulo, estado) in situacoes" :key="estado" :value="estado">{{ rotulo }}</option>
            </select>
          </label>
          <label>
            <span class="rotulo-administrativo">Tipo</span>
            <select v-model="filtros.tipo" class="campo-formulario w-full">
              <option value="">Todos os tipos</option>
              <option v-for="(rotulo, tipo) in tipos" :key="tipo" :value="tipo">{{ rotulo }}</option>
            </select>
          </label>
          <label>
            <span class="rotulo-administrativo">Data inicial</span>
            <input v-model="filtros.inicio" type="date" :max="filtros.fim || undefined" class="campo-formulario w-full" />
          </label>
          <label>
            <span class="rotulo-administrativo">Data final</span>
            <input v-model="filtros.fim" type="date" :min="filtros.inicio || undefined" class="campo-formulario w-full" />
          </label>
          <div class="flex items-end">
            <button type="submit" class="botao botao--compacto" :disabled="carregando">Aplicar filtros</button>
          </div>
        </form>

        <div v-if="administrativo && resumo && Object.keys(resumo).length" class="grid gap-2 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-3"
          aria-label="Resumo por situação">
          <button v-for="(quantidade, situacao) in resumo" :key="situacao" type="button"
            class="botao botao--contorno botao--compacto resumo-pos-venda text-left" :aria-pressed="filtrosAtivos.situacao === situacao"
            :disabled="carregando" @click="filtrarSituacao(situacao)">
            {{ situacoes[situacao] || situacao }} · {{ quantidade }}
          </button>
        </div>
        <div v-if="administrativo && !carregando && !erro" class="px-4 pb-3 text-sm texto-suave" role="status">
          {{ total === 1 ? '1 solicitação encontrada' : total + ' solicitações encontradas' }}
        </div>

        <ul v-if="!carregando && itens.length" class="list-none m-0 p-0">
          <li v-for="item in itens" :key="item.id"
            class="grid gap-2 border-0 border-t border-solid borda-suave py-4 text-sm sm:grid-cols-2"
            :class="{ 'px-4': administrativo }">
            <template v-if="elegiveis">
              <div class="break-words">
                <router-link :to="{ name: 'meu-pedido', params: { id: item.id } }" class="link-textual">
                  Pedido {{ item.numero }}
                </router-link>
                <p v-if="item.entregueEm" class="texto-suave mt-1">
                  Entregue em {{ formatarDataAdministrativa(item.entregueEm) }}
                </p>
              </div>
              <router-link :to="{ name: 'nova-solicitacao-pos-venda', params: { id: item.id } }"
                class="link-textual underline sm:justify-self-end" :aria-label="'Solicitar para o pedido ' + item.numero">
                Solicitar troca ou devolução
              </router-link>
            </template>
            <template v-else>
              <div class="min-w-0 break-words">
                <router-link :to="{ name: rotaDetalhe, params: { id: item.id } }"
                  :class="administrativo ? 'link-administrativo' : 'link-textual underline'">
                  {{ tipos[item.tipo] }} nº {{ item.id }}
                </router-link>
                <p class="texto-suave mt-1">Pedido {{ item.pedidoNumero }} · {{ formatarDataAdministrativa(item.criadoEm) }}</p>
                <p v-if="administrativo && item.cliente" class="mt-1">{{ item.cliente.nome }} · {{ item.cliente.email }}</p>
              </div>
              <div class="sm:justify-self-end">
                <IndicadorPosVenda :situacao="item.situacao" />
              </div>
            </template>
          </li>
        </ul>
        <p v-else-if="!carregando && !erro" class="py-4 text-sm texto-suave" :class="{ 'px-4': administrativo }">
          {{ elegiveis ? 'Você não tem pedidos elegíveis no momento.' : 'Nenhuma solicitação encontrada.' }}
        </p>

        <PaginacaoAdministrativa :pagina="pagina" :ultima-pagina="ultimaPagina" :carregando="carregando"
          :erro="erro" @navegar="carregar" @recarregar="carregar(pagina)" />
      </section>
    </template>
  </section>
</template>

<script>
import PaginacaoAdministrativa from '@/modulos/administracao/componentes/PaginacaoAdministrativa.vue'
import { formatarDataAdministrativa } from '@/compartilhado/utilitarios/formatacao'
import IndicadorPosVenda from '../componentes/IndicadorPosVenda.vue'
import { SITUACOES_POS_VENDA, TIPOS_POS_VENDA } from '../utilitarios/pos-venda'

export default {
  name: 'TelaListaPosVenda',
  components: { IndicadorPosVenda, PaginacaoAdministrativa },
  props: {
    administrativo: { type: Boolean, default: false },
    elegiveis: { type: Boolean, default: false },
  },
  data: () => ({
    pagina: 1, porPagina: 20, total: 0, itens: [], carregando: false, erro: '',
    filtros: { busca: '', situacao: '', tipo: '', inicio: '', fim: '' },
    filtrosAtivos: {}, resumo: null, situacoes: SITUACOES_POS_VENDA, tipos: TIPOS_POS_VENDA,
  }),
  computed: {
    simulacao() { return this.$store.state.simulacao },
    ultimaPagina() { return Math.max(1, Math.ceil(this.total / this.porPagina)) },
    rotaDetalhe() { return this.administrativo ? 'detalhe-pos-venda-administrativo' : 'minha-solicitacao-pos-venda' },
  },
  watch: {
    elegiveis: { immediate: true, handler() { this.carregar(1) } },
  },
  beforeDestroy() { if (this.controle) this.controle.abort() },
  methods: {
    formatarDataAdministrativa,
    filtrar() {
      this.filtrosAtivos = { ...this.filtros }
      return this.carregar(1)
    },
    filtrarSituacao(situacao) {
      this.filtros.situacao = this.filtrosAtivos.situacao === situacao ? '' : situacao
      return this.filtrar()
    },
    async carregar(pagina = 1) {
      if (this.simulacao) return
      if (this.controle) this.controle.abort()
      const controle = new AbortController()
      this.controle = controle
      this.carregando = true
      this.erro = ''
      this.pagina = pagina
      const sinal = controle.signal
      const parametros = { ...this.filtrosAtivos, pagina, porPagina: this.porPagina }
      try {
        const dados = this.elegiveis
          ? await this.$store.dispatch('posVenda/listarElegiveis', { ...parametros, sinal })
          : await this.$store.dispatch('posVenda/listar', { administrativo: this.administrativo, parametros, sinal })
        if (!sinal.aborted) {
          this.itens = dados.itens
          this.pagina = dados.pagina
          this.porPagina = dados.porPagina
          this.total = dados.total
          this.resumo = dados.resumo || null
        }
      } catch (erro) {
        if (!sinal.aborted) this.erro = erro.message
      } finally {
        if (!sinal.aborted) this.carregando = false
      }
    },
  },
}
</script>

<style scoped>
.resumo-pos-venda[aria-pressed='true'] {
  box-shadow: inset 0 0 0 1px currentColor;
}
</style>
