<template>
  <section>
    <router-link :to="{ name: 'pedidos-administrativos' }" class="link-administrativo text-sm">Vendas e
      pedidos</router-link>
    <header class="cabecalho-pagina-administrativa mt-3">
      <div class="min-w-0">
        <h1 class="titulo-pagina break-words">{{ pedido ? 'Pedido ' + pedido.numero : 'Pedido não encontrado' }}</h1>
        <p v-if="pedido" class="mt-2 text-sm texto-suave">{{ formatarDataAdministrativa(pedido.criadoEm, true) }}</p>
      </div>
      <IndicadorSituacao v-if="pedido" :situacao="pedido.situacao" />
    </header>

    <div v-if="pedido" class="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <div class="grid min-w-0 grid-cols-1 gap-5 xl:col-span-2">
        <section class="painel-administrativo min-w-0">
          <header class="cabecalho-painel-administrativo">
            <h2 class="titulo-secao-administrativa">Itens do pedido</h2>
          </header>
          <div class="overflow-x-auto" tabindex="0" aria-label="Tabela de itens do pedido">
            <table class="tabela-administrativa itens-pedido">
              <thead>
                <tr>
                  <th scope="col">Produto</th>
                  <th scope="col">Tamanho</th>
                  <th scope="col">Qtd.</th>
                  <th scope="col">Unitário</th>
                  <th scope="col">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(item, indice) in pedido.itens" :key="indice">
                  <td><span class="block font-medium">{{ item.nome }}</span><span class="text-xs texto-suave">{{
                      item.sku }}</span></td>
                  <td>{{ [item.cor, item.tamanho].filter(Boolean).join(' · ') }}</td>
                  <td>{{ item.quantidade }}</td>
                  <td class="whitespace-nowrap">{{ formatarPreco(item.preco) }}</td>
                  <td class="whitespace-nowrap">{{ formatarPreco(item.preco * item.quantidade) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div class="grid gap-5 sm:grid-cols-2">
          <section class="painel-administrativo p-4 sm:p-6">
            <h2 class="titulo-secao-administrativa mb-3">Cliente</h2>
            <p class="text-sm font-medium">{{ pedido.cliente.nome }}</p>
            <p class="mt-1 text-sm texto-suave break-words">{{ pedido.cliente.email }}</p>
            <p class="mt-1 text-sm texto-suave">{{ pedido.cliente.telefone }}</p>
          </section>
          <section class="painel-administrativo p-4 sm:p-6">
            <h2 class="titulo-secao-administrativa mb-3">Entrega</h2>
            <address class="text-sm not-italic">
              {{ pedido.endereco.rua }}, {{ pedido.endereco.numero }}<span v-if="pedido.endereco.complemento"> · {{
                pedido.endereco.complemento }}</span><br />
              {{ pedido.endereco.bairro }} · {{ pedido.endereco.cidade }} / {{ pedido.endereco.estado }}<br />
              {{ pedido.endereco.cep }}
            </address>
            <p class="mt-2 text-sm texto-suave">{{ pedido.frete.nome }} · {{ formatarPreco(pedido.frete.preco) }}</p>
            <p v-if="pedido.frete.dias" class="mt-1 text-sm texto-suave">{{ prazoEntrega(pedido.frete.dias) }}</p>
            <p v-if="pedido.rastreamento" class="mt-1 text-sm">Rastreamento · {{ pedido.rastreamento }}</p>
          </section>
        </div>
      </div>

      <div class="grid min-w-0 gap-5 content-start">
        <section class="painel-administrativo p-4 sm:p-6">
          <h2 class="titulo-secao-administrativa mb-3">Pagamento</h2>
          <IndicadorSituacao :situacao="pedido.situacaoPagamento" pagamento />
          <FinanceiroPedido v-if="pedido.financeiro" :pedido-id="String(pedido.id)" :dados="pedido.financeiro"
            @atualizado="pedidoAtual = $event" />
          <p v-else-if="pedido.formaPagamento" class="mt-3 text-sm">{{ pedido.formaPagamento }}<span
              v-if="pedido.parcelas > 1"> · {{ pedido.parcelas }} parcelas</span></p>
          <p v-if="pedido.cupom" class="mt-3 text-sm">Cupom {{ pedido.cupom }} · {{ formatarPreco(pedido.desconto) }} de
            desconto</p>
          <p v-if="pedido.reservaExpiraEm && pedido.podeCancelar" class="mt-2 text-sm texto-suave">Reserva até {{
            formatarDataAdministrativa(pedido.reservaExpiraEm, true) }}</p>
          <p class="mt-3 flex justify-between gap-2 text-sm font-medium"><span>Total do pedido</span><span>{{
            formatarPreco(pedido.total) }}</span></p>
        </section>

        <section class="painel-administrativo p-4 sm:p-6">
          <h2 class="titulo-secao-administrativa mb-3">Atualizar pedido</h2>
          <p v-if="pedido.situacao === 'aguardando-envio'"
            class="indicador-administrativo indicador-administrativo--aviso mb-4">Pendente de postagem</p>
          <p v-if="!simulacao && !situacoesDisponiveis.length" class="text-sm texto-suave">Sem alterações disponíveis
            neste estado.</p>
          <form v-else class="grid gap-4" :aria-busy="salvando" @submit.prevent="salvar">
            <label>
              <span class="rotulo-administrativo">Status do pedido</span>
              <select v-model="situacao" class="campo-formulario w-full" :disabled="bloqueado">
                <option v-for="opcao in situacoesDisponiveis" :key="opcao.id" :value="opcao.id">{{ opcao.rotulo }}
                </option>
              </select>
            </label>
            <label v-if="simulacao || situacao === 'enviado'">
              <span class="rotulo-administrativo">Código de rastreamento dos Correios</span>
              <input v-model.trim="rastreamento" class="campo-formulario w-full" type="text" maxlength="13"
                autocapitalize="characters" spellcheck="false" :aria-invalid="Boolean(erroRastreamento)"
                :aria-describedby="erroRastreamento ? 'erro-rastreamento-pedido' : null" :disabled="bloqueado" />
            </label>
            <p v-if="erroRastreamento" id="erro-rastreamento-pedido" class="erro-campo-administrativo" role="alert">{{
              erroRastreamento }}</p>
            <p v-if="erro" class="erro-campo-administrativo" role="alert">{{ erro }}</p>
            <p v-if="mensagem" class="mensagem-administrativa" role="status">{{ mensagem }}</p>
            <button type="submit" class="botao w-full" :disabled="bloqueado">Salvar alterações</button>
          </form>
        </section>
      </div>
    </div>
  </section>
</template>

<script>
import IndicadorSituacao from '../componentes/IndicadorSituacao.vue'
import FinanceiroPedido from '@/modulos/pagamentos/componentes/FinanceiroPedido.vue'
import { formatarDataAdministrativa, formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { SITUACOES_PEDIDO } from '../utilitarios/pedidos'
import { prazoEntrega } from '@/modulos/frete/utilitarios/frete'

export default {
  name: 'TelaDetalhesPedidoAdministrativo',
  props: { registro: { type: Object, default: null } },
  components: { IndicadorSituacao, FinanceiroPedido },
  data() {
    return { situacao: '', rastreamento: '', pedidoAtual: null, mensagem: '', erro: '', erroRastreamento: '', salvando: false }
  },
  computed: {
    pedido() { return this.pedidoAtual || (this.$store.state.simulacao ? this.$store.getters['pedidos/porId'](this.$route.params.id) : this.registro) },
    simulacao() { return this.$store.state.simulacao },
    situacoesDisponiveis() {
      return this.simulacao ? SITUACOES_PEDIDO.filter(({ id }) => !['expirado', 'excecao-financeira'].includes(id))
        : SITUACOES_PEDIDO.filter(({ id }) => this.pedido && this.pedido.situacoesPermitidas.includes(id))
    },
    bloqueado() { return this.salvando || this.pedido.situacao === 'cancelado' || !this.situacao },
  },
  watch: {
    pedido: {
      immediate: true,
      handler(pedido, anterior) {
        if (!pedido || (anterior && anterior.id === pedido.id)) return
        this.situacao = this.simulacao ? pedido.situacao : (pedido.situacoesPermitidas[0] || '')
        this.rastreamento = pedido.rastreamento
      },
    },
  },
  methods: {
    formatarPreco, formatarDataAdministrativa, prazoEntrega,
    async salvar() {
      if (!this.pedido || this.bloqueado) return
      this.mensagem = ''
      this.erro = ''
      this.erroRastreamento = ''
      this.salvando = true
      try {
        const pedido = await this.$store.dispatch('pedidos/atualizar', {
          id: this.pedido.id, situacao: this.situacao, rastreamento: this.rastreamento,
        })
        if (!this.$store.state.simulacao) this.pedidoAtual = pedido
        this.situacao = this.simulacao ? pedido.situacao : (pedido.situacoesPermitidas[0] || '')
        this.rastreamento = pedido.rastreamento
        this.mensagem = 'Pedido atualizado.'
      } catch (erro) {
        if (erro.codigo === 'rastreamento-invalido') this.erroRastreamento = erro.message
        else this.erro = erro.message
      } finally {
        this.salvando = false
      }
    },
  },
}
</script>

<style scoped>
.itens-pedido {
  min-width: 450px;
}

input:disabled,
select:disabled,
button:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
