<template>
  <section class="recipiente pt-8 pb-14">
    <router-link :to="{ name: 'conta' }" class="link-textual">Minha conta</router-link>
    <p v-if="carregando" class="mt-4" role="status">Carregando pedido…</p>
    <p v-if="erro" class="mt-4 text-sm" role="alert">
      {{ erro }}
      <button v-if="!pedido" type="button" class="link-textual" @click="carregar">Tentar novamente</button>
    </p>
    <template v-if="pedido">
      <h1 class="titulo-pagina mt-4 break-words">Pedido {{ pedido.numero }}</h1>
      <p class="mt-2 text-sm texto-suave">{{ formatarDataAdministrativa(pedido.criadoEm, true) }}</p>
      <div class="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <span>Pedido ·
          <IndicadorSituacao :situacao="pedido.situacao" />
        </span>
        <span>Pagamento ·
          <IndicadorSituacao :situacao="pedido.situacaoPagamento" pagamento />
        </span>
      </div>
      <PagamentoPedido v-if="!simulacao" :key="pedido.id + ':' + versaoPagamento" :id="String(pedido.id)"
        :total="pedido.total" :retorno="$route.query.retorno" @atualizado="atualizarPedido" />
      <p v-if="!simulacao && pedido.situacao === 'aguardando-pagamento' && pedido.reservaExpiraEm"
        class="mt-3 text-sm texto-suave">
        Reserva até {{ formatarDataAdministrativa(pedido.reservaExpiraEm, true) }}.
      </p>
      <p v-if="pedido.situacao === 'excecao-financeira'" class="mt-3 text-sm" role="status">
        A MALF está analisando o pagamento antes de confirmar a entrega.
      </p>
      <div class="mt-6 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 class="mb-3 text-lg font-medium">Produtos</h2>
          <ul>
            <li v-for="(item, indice) in pedido.itens" :key="indice"
              class="py-3 border-0 border-t border-solid borda-suave">
              <p class="font-medium">{{ item.nome }}</p>
              <p class="text-sm texto-suave">{{ [item.cor, item.tamanho, item.sku].filter(Boolean).join(' · ') }}</p>
              <p class="text-sm">{{ item.quantidade }} × {{ formatarPreco(item.preco) }}</p>
            </li>
          </ul>
          <p v-if="pedido.subtotal !== undefined" class="text-sm">Subtotal · {{ formatarPreco(pedido.subtotal) }}</p>
          <p class="text-sm">Desconto<span v-if="pedido.cupom"> ({{ pedido.cupom }})</span> · {{
            formatarPreco(pedido.desconto) }}</p>
          <p class="mt-2 font-medium">Total · {{ formatarPreco(pedido.total) }}</p>
        </section>
        <section>
          <h2 class="mb-3 text-lg font-medium">Entrega</h2>
          <div v-if="pedido.expedicao" class="mb-3 text-sm">
            <IndicadorSituacao :situacao="pedido.expedicao.situacao" expedicao />
            <p v-if="pedido.expedicao.postadoEm" class="mt-2 texto-suave">
              Postado em {{ formatarDataAdministrativa(pedido.expedicao.postadoEm, true) }}
            </p>
            <p v-if="pedido.expedicao.entregueEm" class="mt-2 texto-suave">
              Entregue em {{ formatarDataAdministrativa(pedido.expedicao.entregueEm, true) }}
            </p>
            <p v-if="ultimaAtualizacao && !rastreamento" class="mt-2">
              {{ ultimaAtualizacao.descricao }} · {{ formatarDataAdministrativa(ultimaAtualizacao.ocorridoEm, true) }}
            </p>
          </div>
          <address class="text-sm not-italic">
            <span v-if="pedido.endereco.destinatario">{{ pedido.endereco.destinatario }}<br /></span>
            {{ pedido.endereco.rua }}, {{ pedido.endereco.numero }}<span v-if="pedido.endereco.complemento"> · {{
              pedido.endereco.complemento }}</span><br />
            {{ pedido.endereco.bairro }} · {{ pedido.endereco.cidade }} / {{ pedido.endereco.estado }}<br />
            {{ pedido.endereco.cep }}
          </address>
          <p class="mt-3 text-sm">{{ pedido.frete.nome }} · {{ formatarPreco(pedido.frete.preco) }} · {{
            prazoEntrega(pedido.frete.dias) }}</p>
          <template v-if="pedido.rastreamento">
            <p class="mt-3 text-sm">Rastreamento · {{ pedido.rastreamento }}</p>
            <button type="button" class="link-textual text-sm" :disabled="rastreando" @click="rastrear">
              {{ rastreando ? 'Consultando…' : 'Consultar Correios' }}
            </button>
            <p v-if="rastreando" role="status" class="sr-only">Consultando o rastreamento dos Correios.</p>
            <p v-if="erroRastreamento" role="alert" class="text-sm">{{ erroRastreamento }}</p>
            <ul v-if="rastreamento" class="mt-2 text-sm">
              <li v-for="(evento, i) in rastreamento.eventos" :key="i">
                {{ evento.ocorridoEm ? formatarDataRastreamento(evento.ocorridoEm) + ' · ' : '' }}{{
                  evento.descricao }}
                <span v-if="evento.localizacao" class="block texto-suave">{{ evento.localizacao }}</span>
              </li>
            </ul>
          </template>
        </section>
      </div>
      <div v-if="!simulacao" class="mt-6 flex flex-wrap items-center gap-4 text-sm">
        <router-link v-if="pedido.situacao === 'entregue' || (pedido.expedicao && pedido.expedicao.entregueEm)"
          :to="{ name: 'nova-solicitacao-pos-venda', params: { id: pedido.id } }" class="botao botao--contorno">
          Solicitar troca ou devolução
        </router-link>
        <router-link :to="{ name: 'meu-pos-venda' }" class="link-textual">Minhas solicitações de pós-venda</router-link>
      </div>
      <div v-if="pedido.podeCancelar && !simulacao" class="mt-7 text-sm">
        <button v-if="!confirmando" type="button" class="botao botao--contorno" @click="confirmando = true">Cancelar
          pedido</button>
        <div v-else class="flex flex-wrap items-center gap-3">
          <p class="w-full texto-suave">Se você já iniciou um pagamento, ele ainda poderá ser confirmado e encaminhado
            para
            análise.</p>
          <button type="button" class="botao botao--contorno" :disabled="cancelando" @click="cancelar">
            {{ cancelando ? 'Cancelando…' : 'Confirmar cancelamento' }}
          </button>
          <button type="button" class="link-textual" :disabled="cancelando" @click="confirmando = false">Manter
            pedido</button>
        </div>
      </div>
      <p v-if="mensagem" class="mt-4 text-sm" role="status">{{ mensagem }}</p>
    </template>
  </section>
</template>

<script>
import IndicadorSituacao from '../componentes/IndicadorSituacao.vue'
import PagamentoPedido from '@/modulos/pagamentos/componentes/PagamentoPedido.vue'
import { formatarPreco, formatarDataAdministrativa } from '@/compartilhado/utilitarios/formatacao'
import { prazoEntrega } from '@/modulos/frete/utilitarios/frete'

export default {
  name: 'TelaMeuPedido',
  components: { IndicadorSituacao, PagamentoPedido },
  data() {
    return {
      pedido: null, carregando: false, erro: '', mensagem: '', confirmando: false, cancelando: false,
      rastreamento: null, rastreando: false, erroRastreamento: '', versaoPagamento: 0
    }
  },
  computed: {
    simulacao() { return this.$store.state.simulacao },
    ultimaAtualizacao() { return this.pedido && this.pedido.expedicao && this.pedido.expedicao.ultimaAtualizacao },
  },
  watch: { '$route.params.id': { immediate: true, handler: 'carregar' } },
  methods: {
    formatarPreco, formatarDataAdministrativa, prazoEntrega,
    formatarDataRastreamento(valor) {
      const semFuso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(valor)
      const data = semFuso ? valor + '-03:00' : valor
      return formatarDataAdministrativa(data, true)
    },
    async carregar() {
      const { id } = this.$route.params
      this.carregando = true
      this.pedido = null
      this.erro = ''
      this.mensagem = ''
      this.confirmando = false
      this.rastreamento = null
      this.erroRastreamento = ''
      try {
        const pedido = await this.$store.dispatch('pedidos/consultarMeu', id)
        if (id === this.$route.params.id) this.pedido = pedido
      } catch (erro) {
        if (id === this.$route.params.id) this.erro = erro.message
      } finally {
        if (id === this.$route.params.id) this.carregando = false
      }
    },
    async atualizarPedido() {
      const { id } = this.$route.params
      try {
        const pedido = await this.$store.dispatch('pedidos/consultarMeu', id)
        if (id === this.$route.params.id) this.pedido = pedido
      } catch (erro) {
        if (id === this.$route.params.id) this.erro = erro.message
      }
    },
    async cancelar() {
      if (this.cancelando) return
      const { id } = this.pedido
      this.cancelando = true
      this.erro = ''
      try {
        const pedido = await this.$store.dispatch('pedidos/cancelarMeu', id)
        if (id === this.$route.params.id) {
          this.pedido = pedido
          this.confirmando = false
          this.mensagem = 'Pedido cancelado.'
          this.versaoPagamento++
        }
      } catch (erro) {
        if (id === this.$route.params.id) this.erro = erro.message
      } finally {
        this.cancelando = false
      }
    },
    async rastrear() {
      const { id } = this.pedido
      this.rastreando = true
      this.erroRastreamento = ''
      try {
        const rastreamento = await this.$store.dispatch('fretes/rastrear', id)
        if (id === this.$route.params.id) this.rastreamento = rastreamento
      } catch (erro) {
        if (id === this.$route.params.id) this.erroRastreamento = erro.message
      } finally {
        this.rastreando = false
      }
    },
  },
}
</script>
