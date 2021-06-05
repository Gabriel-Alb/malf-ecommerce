<template>
  <section :class="{ 'recipiente pt-8 pb-14': !administrativo }">
    <router-link :to="{ name: administrativo ? 'pos-venda-administrativo' : 'meu-pos-venda' }" class="link-textual">
      Trocas e devoluções
    </router-link>

    <p v-if="simulacao" class="mt-4" role="status">Trocas e devoluções estão disponíveis apenas na loja integrada à API.</p>
    <p v-else-if="carregando" class="mt-4" role="status">Carregando solicitação…</p>
    <div v-else-if="erroConsulta" class="mt-4">
      <p class="text-sm" role="alert">{{ erroConsulta }}</p>
      <button type="button" class="link-textual mt-2" @click="carregar">Tentar novamente</button>
    </div>

    <template v-else-if="solicitacao">
      <header class="mt-4 mb-5">
        <h1 class="titulo-pagina break-words">{{ tipos[solicitacao.tipo] }} nº {{ solicitacao.id }}</h1>
        <p v-if="mensagem" ref="mensagem" class="mt-3 text-sm" role="status" tabindex="-1">{{ mensagem }}</p>
        <div class="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <IndicadorPosVenda :situacao="solicitacao.situacao" />
          <router-link :to="{ name: administrativo ? 'detalhes-pedido' : 'meu-pedido', params: { id: solicitacao.pedidoId } }"
            class="link-textual">Pedido {{ solicitacao.pedidoNumero }}</router-link>
          <span class="texto-suave">{{ formatarDataAdministrativa(solicitacao.criadoEm, true) }}</span>
        </div>
        <p v-if="administrativo && solicitacao.cliente" class="mt-3 text-sm break-words">
          {{ solicitacao.cliente.nome }} · {{ solicitacao.cliente.email }}
        </p>
      </header>
      <div class="grid gap-5 lg:grid-cols-2">
        <div class="min-w-0 space-y-5">
          <section :class="{ 'painel-administrativo p-4': administrativo }">
            <h2 class="text-lg font-medium">Produtos</h2>
            <ul class="mt-2 mb-0 p-0 list-none">
              <li v-for="item in solicitacao.itens" :key="item.id" class="border-0 border-t border-solid borda-suave py-3 text-sm">
                <p class="font-medium break-words">{{ item.nome }}</p>
                <p class="texto-suave break-words">{{ [item.cor, item.tamanho, item.sku].filter(Boolean).join(' · ') }}</p>
                <p>Quantidade · {{ item.quantidade }}</p>
                <p v-if="item.substituicao" class="break-words">
                  Substituição · {{ [item.substituicao.cor, item.substituicao.tamanho].filter(Boolean).join(' · ') || 'Variação padrão' }}
                </p>
                <p v-if="administrativo && item.quantidadeRevenda !== null && item.quantidadeRevenda !== undefined">
                  Unidades para revenda · {{ item.quantidadeRevenda }}
                </p>
              </li>
            </ul>
            <p v-if="administrativo && solicitacao.reservadaEm" class="mt-2 text-sm">
              Reserva de substituição registrada em {{ formatarDataAdministrativa(solicitacao.reservadaEm, true) }}.
            </p>
            <dl class="m-0 border-0 border-t border-solid borda-suave pt-3 text-sm">
              <div>
                <dt class="font-medium">Motivo informado</dt>
                <dd class="m-0">{{ motivos[solicitacao.motivo] || solicitacao.motivo }}</dd>
              </div>
              <div v-if="solicitacao.descobertoEm" class="mt-2">
                <dt class="font-medium">Data em que o defeito foi percebido</dt>
                <dd class="m-0"><time :datetime="solicitacao.descobertoEm">{{ formatarDataAdministrativa(solicitacao.descobertoEm + 'T12:00:00-03:00') }}</time></dd>
              </div>
              <div v-if="solicitacao.observacoes" class="mt-2">
                <dt class="font-medium">Observações</dt>
                <dd class="m-0 whitespace-pre-line break-words">{{ solicitacao.observacoes }}</dd>
              </div>
            </dl>
          </section>

          <section :class="{ 'painel-administrativo p-4': administrativo }">
            <h2 class="text-lg font-medium">Envio e reembolso</h2>
            <div class="mt-2 space-y-3 text-sm">
              <div v-if="solicitacao.instrucoes">
                <h3 class="font-medium">Instruções de postagem</h3>
                <p class="whitespace-pre-line break-words">{{ solicitacao.instrucoes }}</p>
              </div>
              <p v-if="solicitacao.codigoPostagem" class="break-words">
                Código de autorização de postagem · <strong>{{ solicitacao.codigoPostagem }}</strong>
              </p>
              <RastreamentoPosVenda v-if="solicitacao.codigoRastreamento" :id="String(solicitacao.id)"
                :key="'retorno-' + solicitacao.codigoRastreamento" :codigo="solicitacao.codigoRastreamento"
                :administrativo="administrativo" titulo="Rastreio da devolução" />
              <RastreamentoPosVenda v-if="solicitacao.codigoSubstituicao" :id="String(solicitacao.id)"
                :key="'substituicao-' + solicitacao.codigoSubstituicao" :codigo="solicitacao.codigoSubstituicao"
                :administrativo="administrativo" titulo="Rastreio da substituição" etapa="substituicao" />
              <template v-if="solicitacao.tipo === 'devolucao' && solicitacao.reembolsoCentavos !== null && solicitacao.reembolsoCentavos !== undefined">
                <p>{{ solicitacao.reembolsoExternoId ? 'Reembolso confirmado' : 'Valor calculado para reembolso' }} ·
                  <strong>{{ formatarPreco(solicitacao.reembolsoCentavos / 100) }}</strong>
                </p>
                <p v-if="solicitacao.reembolsoExternoId">Referência no Mercado Pago · {{ solicitacao.reembolsoExternoId }}</p>
              </template>
              <p v-if="!temEnvio" class="texto-suave">As instruções e os códigos de envio aparecem aqui quando registrados.</p>
            </div>
          </section>
        </div>

        <div class="min-w-0 space-y-5">
          <MovimentacaoPosVenda v-if="administrativo" :key="solicitacao.id + ':' + solicitacao.situacao"
            :solicitacao="solicitacao" @atualizado="atualizar" @recarregar="carregar" />
          <section :class="{ 'painel-administrativo p-4': administrativo }">
            <h2 class="text-lg font-medium">Histórico</h2>
            <ol class="mt-2 mb-0 p-0 list-none">
              <li v-for="movimento in solicitacao.historico" :key="movimento.id"
                class="border-0 border-t border-solid borda-suave py-3 text-sm">
                <p class="font-medium">{{ rotuloSituacao(movimento.situacao) }}</p>
                <p class="texto-suave break-words">
                  <time :datetime="movimento.criadoEm">{{ formatarDataAdministrativa(movimento.criadoEm, true) }}</time>
                  <span v-if="administrativo && movimento.administrador"> · {{ movimento.administrador }}</span>
                </p>
                <p v-if="movimento.justificativa" class="mt-1 whitespace-pre-line break-words">{{ movimento.justificativa }}</p>
              </li>
            </ol>
          </section>

          <section v-if="podeCancelar" aria-label="Cancelamento da solicitação">
            <button v-if="!confirmando" ref="iniciarCancelamento" type="button" class="botao botao--contorno" @click="pedirConfirmacao">
              Cancelar solicitação
            </button>
            <div v-else class="text-sm">
              <p role="status">Confirma o cancelamento desta solicitação?</p>
              <div class="mt-2 flex flex-wrap items-center gap-3">
                <button ref="confirmar" type="button" class="botao botao--contorno" :disabled="cancelando" @click="cancelar">
                  {{ cancelando ? 'Cancelando…' : 'Confirmar cancelamento' }}
                </button>
                <button type="button" class="link-textual" :disabled="cancelando" @click="manterSolicitacao">Manter solicitação</button>
              </div>
            </div>
            <p v-if="erro" ref="erro" class="mt-2 text-sm" role="alert" tabindex="-1">{{ erro }}</p>
          </section>
        </div>
      </div>
    </template>
  </section>
</template>

<script>
import { formatarDataAdministrativa, formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import IndicadorPosVenda from '../componentes/IndicadorPosVenda.vue'
import MovimentacaoPosVenda from '../componentes/MovimentacaoPosVenda.vue'
import RastreamentoPosVenda from '../componentes/RastreamentoPosVenda.vue'
import { MOTIVOS_POS_VENDA, TIPOS_POS_VENDA, prepararTentativa, rotuloSituacao } from '../utilitarios/pos-venda'

export default {
  name: 'TelaDetalhePosVenda',
  components: { IndicadorPosVenda, MovimentacaoPosVenda, RastreamentoPosVenda },
  props: {
    id: { type: String, required: true },
    administrativo: { type: Boolean, default: false },
  },
  data: () => ({
    solicitacao: null, carregando: false, erroConsulta: '', erro: '', mensagem: '', confirmando: false, cancelando: false,
    motivos: MOTIVOS_POS_VENDA, tipos: TIPOS_POS_VENDA,
  }),
  computed: {
    simulacao() { return this.$store.state.simulacao },
    podeCancelar() {
      return !this.administrativo && this.solicitacao && this.solicitacao.podeCancelar
    },
    temEnvio() {
      const { instrucoes, codigoPostagem, codigoRastreamento, codigoSubstituicao } = this.solicitacao
      return Boolean(instrucoes || codigoPostagem || codigoRastreamento || codigoSubstituicao)
    },
  },
  watch: { id: { immediate: true, handler: 'carregar' } },
  beforeDestroy() { if (this.controle) this.controle.abort() },
  methods: {
    formatarPreco, formatarDataAdministrativa, rotuloSituacao,
    async carregar() {
      if (this.simulacao) return
      if (this.controle) this.controle.abort()
      const controle = new AbortController()
      this.controle = controle
      this.carregando = true
      this.solicitacao = null
      this.erroConsulta = ''
      this.mensagem = ''
      this.erro = ''
      this.confirmando = false
      this.cancelando = false
      this.tentativa = null
      try {
        const solicitacao = await this.$store.dispatch('posVenda/consultar', {
          id: this.id, administrativo: this.administrativo, sinal: controle.signal,
        })
        if (!controle.signal.aborted) this.solicitacao = solicitacao
      } catch (erro) {
        if (!controle.signal.aborted) this.erroConsulta = erro.message
      } finally {
        if (!controle.signal.aborted) this.carregando = false
      }
    },
    atualizar(solicitacao) {
      this.solicitacao = solicitacao
      this.confirmando = false
      this.mensagem = 'Solicitação atualizada. ' + rotuloSituacao(solicitacao.situacao) + '.'
      this.$nextTick(() => { if (this.$refs.mensagem) this.$refs.mensagem.focus() })
    },
    pedirConfirmacao() {
      this.confirmando = true
      this.$nextTick(() => { if (this.$refs.confirmar) this.$refs.confirmar.focus() })
    },
    manterSolicitacao() {
      this.confirmando = false
      this.$nextTick(() => { if (this.$refs.iniciarCancelamento) this.$refs.iniciarCancelamento.focus() })
    },
    async cancelar() {
      if (!this.podeCancelar || this.cancelando) return
      const { id, controle } = this
      this.cancelando = true
      this.erro = ''
      try {
        this.tentativa = prepararTentativa(this.tentativa, id, null)
        const atualizada = await this.$store.dispatch('posVenda/cancelar', { id, chave: this.tentativa.chave })
        if (!controle.signal.aborted) this.atualizar(atualizada)
      } catch (erro) {
        if (!controle.signal.aborted) {
          this.erro = erro.message
          this.$nextTick(() => { if (this.$refs.erro) this.$refs.erro.focus() })
        }
      } finally {
        if (!controle.signal.aborted) this.cancelando = false
      }
    },
  },
}
</script>
