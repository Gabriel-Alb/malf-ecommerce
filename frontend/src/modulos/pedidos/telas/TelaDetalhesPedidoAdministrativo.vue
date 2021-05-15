<template>
  <section>
    <router-link :to="{ name: emExpedicao ? 'expedicao-administrativa' : 'pedidos-administrativos' }"
      class="link-administrativo text-sm">{{ emExpedicao ? 'Expedição' : 'Vendas e pedidos' }}</router-link>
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

        <section v-if="pedido.expedicao" class="painel-administrativo p-4 sm:p-6">
          <h2 class="titulo-secao-administrativa mb-3">Histórico de movimentações</h2>
          <ol v-if="pedido.expedicao.historico.length" class="list-none m-0 p-0 text-sm">
            <li v-for="evento in pedido.expedicao.historico" :key="evento.id"
              class="py-3 border-0 border-t border-solid borda-suave">
              <p class="font-medium">{{ movimentos[evento.tipo] || evento.tipo }}</p>
              <p v-if="evento.descricao">{{ evento.descricao }}</p>
              <p class="texto-suave">
                {{ formatarDataAdministrativa(evento.ocorridoEm, true) }} · {{ rotuloOrigem(evento) }}
                <span v-if="evento.localizacao"> · {{ evento.localizacao }}</span>
              </p>
            </li>
          </ol>
          <p v-else class="text-sm texto-suave">Nenhuma movimentação registrada.</p>
        </section>
      </div>

      <div class="grid min-w-0 gap-5 content-start" :class="{ 'order-first xl:order-none': emExpedicao }">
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

        <section class="painel-administrativo p-4 sm:p-6" :class="{ 'order-first': emExpedicao }">
          <h2 class="titulo-secao-administrativa mb-3">{{ simulacao ? 'Atualizar pedido' : 'Expedição do pedido' }}</h2>
          <div v-if="pedido.expedicao" class="mb-4 grid gap-2 text-sm">
            <div><IndicadorSituacao :situacao="pedido.expedicao.situacao" expedicao /></div>
            <p v-if="pedido.expedicao.bloqueio">{{ bloqueios[pedido.expedicao.bloqueio] }}</p>
            <p v-if="pedido.expedicao.postadoEm">
              Postado em {{ formatarDataAdministrativa(pedido.expedicao.postadoEm, true) }}
              <span v-if="pedido.expedicao.responsavelId">
                · {{ pedido.expedicao.responsavelNome || 'Operador #' + pedido.expedicao.responsavelId }}
              </span>
            </p>
            <p v-if="pedido.expedicao.rastreamentoAtualizadoEm">Última consulta aos Correios em
              {{ formatarDataAdministrativa(pedido.expedicao.rastreamentoAtualizadoEm, true) }}</p>
            <button v-if="pedido.expedicao.codigoRastreamento" type="button" class="botao botao--contorno w-full"
              :disabled="sincronizando || salvando" @click="sincronizar">
              {{ sincronizando ? 'Consultando Correios…' : 'Atualizar rastreamento' }}
            </button>
          </div>
          <form v-if="situacoesDisponiveis.length" class="grid gap-4" :aria-busy="salvando" @submit.prevent="salvar">
            <label v-if="simulacao">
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
                :aria-describedby="erroRastreamento ? 'erro-rastreamento-pedido' : simulacao ? null : 'ajuda-rastreio'"
                :disabled="bloqueado"
                :required="!simulacao" />
              <span v-if="!simulacao" id="ajuda-rastreio" class="texto-suave text-xs">Use o código do objeto já postado.</span>
            </label>
            <label v-if="!simulacao && situacao === 'enviado'">
              <span class="rotulo-administrativo">Data e hora da postagem (Brasília)</span>
              <input v-model="postadoEm" class="campo-formulario w-full" type="datetime-local"
                :disabled="bloqueado" aria-describedby="ajuda-data-postagem" />
              <span id="ajuda-data-postagem" class="texto-suave text-xs">Opcional. Em branco, registra a hora atual.</span>
            </label>
            <p v-if="erroRastreamento" id="erro-rastreamento-pedido" class="erro-campo-administrativo" role="alert">{{
              erroRastreamento }}</p>
            <button type="submit" class="botao w-full" :disabled="bloqueado">{{ acao }}</button>
          </form>
          <p v-if="erro" class="erro-campo-administrativo mt-3" role="alert">{{ erro }}</p>
          <p v-if="mensagem" class="mensagem-administrativa mt-3" role="status">{{ mensagem }}</p>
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
import { BLOQUEIOS_ENVIO, MOVIMENTACOES_ENVIO } from '../utilitarios/expedicao'
import { prazoEntrega } from '@/modulos/frete/utilitarios/frete'

const ACOES = {
  preparando: 'Iniciar preparação',
  'aguardando-envio': 'Concluir embalagem',
  enviado: 'Registrar postagem',
  entregue: 'Confirmar entrega manualmente',
  cancelado: 'Cancelar pedido',
}

export default {
  name: 'TelaDetalhesPedidoAdministrativo',
  props: { registro: { type: Object, default: null } },
  components: { IndicadorSituacao, FinanceiroPedido },
  data() {
    return {
      situacao: '', rastreamento: '', postadoEm: '', pedidoAtual: null, mensagem: '', erro: '', erroRastreamento: '',
      salvando: false, sincronizando: false, bloqueios: BLOQUEIOS_ENVIO, movimentos: MOVIMENTACOES_ENVIO,
    }
  },
  computed: {
    pedido() { return this.pedidoAtual || (this.$store.state.simulacao ? this.$store.getters['pedidos/porId'](this.$route.params.id) : this.registro) },
    simulacao() { return this.$store.state.simulacao },
    emExpedicao() { return this.$route.name === 'detalhes-expedicao' },
    acao() { return this.simulacao ? 'Salvar alterações' : ACOES[this.situacao] },
    situacoesDisponiveis() {
      return this.simulacao ? SITUACOES_PEDIDO.filter(({ id }) => !['expirado', 'excecao-financeira'].includes(id))
        : SITUACOES_PEDIDO.filter(({ id }) => this.pedido && this.pedido.situacoesPermitidas.includes(id))
    },
    bloqueado() { return this.salvando || this.sincronizando || this.pedido.situacao === 'cancelado' || !this.situacao },
  },
  watch: {
    pedido: {
      immediate: true,
      handler(pedido) {
        if (pedido) this.aplicar(pedido)
      },
    },
  },
  methods: {
    formatarPreco, formatarDataAdministrativa, prazoEntrega,
    rotuloOrigem({ origem, usuarioId, operador }) {
      if (origem === 'correios') return 'Correios'
      if (origem === 'sistema') return 'Sistema'
      if (operador && operador.nome) return operador.nome
      return usuarioId ? 'Operador #' + usuarioId : 'Administração'
    },
    aplicar(pedido) {
      this.situacao = this.simulacao ? pedido.situacao : (pedido.situacoesPermitidas[0] || '')
      this.rastreamento = pedido.rastreamento
      this.postadoEm = ''
    },
    async sincronizar() {
      if (this.salvando || this.sincronizando) return
      this.sincronizando = true
      this.erro = ''
      this.mensagem = ''
      try {
        this.pedidoAtual = await this.$store.dispatch('administracao/sincronizarRastreamento', this.pedido.id)
        this.mensagem = 'Rastreamento atualizado.'
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.sincronizando = false
      }
    },
    async salvar() {
      if (!this.pedido || this.bloqueado) return
      this.mensagem = ''
      this.erro = ''
      this.erroRastreamento = ''
      this.salvando = true
      try {
        const postadoEm = this.situacao === 'enviado' && this.postadoEm
          ? new Date(this.postadoEm + ':00-03:00').toISOString() : undefined
        const pedido = await this.$store.dispatch('pedidos/atualizar', {
          id: this.pedido.id, situacao: this.situacao, rastreamento: this.rastreamento, postadoEm,
        })
        if (!this.$store.state.simulacao) this.pedidoAtual = pedido
        this.aplicar(pedido)
        this.mensagem = 'Pedido atualizado.'
      } catch (erro) {
        if (erro.codigo === 'rastreamento-invalido' || (erro.campos && erro.campos.rastreamento))
          this.erroRastreamento = (erro.campos && erro.campos.rastreamento) || erro.message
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
