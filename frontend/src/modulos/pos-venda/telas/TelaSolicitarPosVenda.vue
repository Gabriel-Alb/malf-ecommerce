<template>
  <section class="recipiente pt-8 pb-14">
    <router-link :to="{ name: 'meu-pedido', params: { id } }" class="link-textual">
      Voltar ao pedido
    </router-link>
    <h1 class="titulo-pagina mt-4">Solicitar troca ou devolução</h1>
    <p v-if="simulacao" class="mt-4" role="status">Trocas e devoluções estão disponíveis apenas na loja integrada à API.</p>
    <p v-else-if="carregando" class="mt-4" role="status">Conferindo a elegibilidade do pedido…</p>
    <div v-else-if="erroConsulta" class="mt-4">
      <p role="alert" class="text-sm">{{ erroConsulta }}</p>
      <button type="button" class="link-textual mt-2" @click="carregar">Tentar novamente</button>
    </div>
    <p v-else-if="!itens.length || !motivos.length" class="mt-4" role="status">
      Este pedido não tem itens disponíveis para troca ou devolução no momento.
    </p>
    <form v-else class="mt-5 max-w-3xl" @submit.prevent="enviar">
      <fieldset class="min-w-0 m-0 p-0 border-0 space-y-4" :disabled="enviando">
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-sm">
            Tipo de solicitação
            <select v-model="valores.tipo" class="campo-formulario block w-full" required>
              <option value="">Selecione</option>
              <option v-for="(rotulo, tipo) in tiposDisponiveis" :key="tipo" :value="tipo">{{ rotulo }}</option>
            </select>
          </label>
          <label class="block text-sm">
            Motivo da solicitação
            <select v-model="valores.motivo" class="campo-formulario block w-full" :disabled="!valores.tipo" required>
              <option value="">Selecione</option>
              <option v-for="motivo in motivosPorTipo" :key="motivo.id" :value="motivo.id">
                {{ motivo.nome || motivosPadrao[motivo.id] }}
              </option>
            </select>
          </label>
        </div>
        <label v-if="valores.motivo === 'defeito-oculto'" class="block text-sm">
          Data em que você percebeu o defeito
          <input v-model="valores.descobertoEm" type="date" class="campo-formulario block w-full sm:w-auto" required />
        </label>
        <fieldset class="min-w-0 m-0 p-0 border-0">
          <legend class="mb-2 text-base font-medium">Produtos</legend>
          <p class="mb-3 text-sm texto-suave">Informe a quantidade dos itens que deseja incluir.</p>
          <ul class="m-0 p-0 list-none">
            <li v-for="item in itens" :key="item.id"
              class="grid gap-3 border-0 border-t border-solid borda-suave py-3 sm:grid-cols-2">
              <div>
                <p class="font-medium break-words">{{ item.nome }}</p>
                <p class="text-sm texto-suave">{{ descrever(item) }}</p>
                <p class="text-sm texto-suave">Até {{ item.quantidadeDisponivel }} unidade(s)</p>
              </div>
              <div>
                <label class="block text-sm">
                  Quantidade <span class="sr-only">de {{ item.nome }} · {{ descrever(item) }}</span>
                  <input v-model.number="item.quantidade" type="number" min="0" :max="item.quantidadeDisponivel"
                    class="campo-formulario block w-full" step="1" />
                </label>
                <label v-if="valores.tipo === 'troca' && item.quantidade > 0" class="block mt-3 text-sm">
                  Variação de substituição <span class="sr-only">de {{ item.nome }} · {{ descrever(item) }}</span>
                  <select v-model="item.variacaoSubstituicaoId" class="campo-formulario block w-full" required>
                    <option value="">Selecione</option>
                    <option v-for="variacao in item.variacoes" :key="variacao.id" :value="variacao.id"
                      :disabled="variacao.disponivel < item.quantidade">
                      {{ descrever(variacao) || 'Variação padrão' }} · {{ variacao.disponivel }} disponível(is)
                    </option>
                  </select>
                </label>
              </div>
            </li>
          </ul>
        </fieldset>
        <label class="block text-sm">
          Observações (opcional)
          <textarea v-model.trim="valores.observacoes" class="campo-formulario block w-full" rows="4" maxlength="1500" />
        </label>
        <button type="submit" class="botao">{{ enviando ? 'Enviando…' : 'Enviar solicitação' }}</button>
      </fieldset>
      <p v-if="erro" ref="erro" class="mt-3 text-sm" role="alert" tabindex="-1">{{ erro }}</p>
    </form>
  </section>
</template>

<script>
import { TIPOS_POS_VENDA, MOTIVOS_POS_VENDA, montarSolicitacao, prepararTentativa } from '../utilitarios/pos-venda'

const valoresIniciais = () => ({ tipo: '', motivo: '', observacoes: '', descobertoEm: '' })

export default {
  name: 'TelaSolicitarPosVenda',
  props: { id: { type: String, required: true } },
  data: () => ({
    motivos: [], itens: [], valores: valoresIniciais(), motivosPadrao: MOTIVOS_POS_VENDA,
    carregando: false, enviando: false, erroConsulta: '', erro: '',
  }),
  computed: {
    simulacao() { return this.$store.state.simulacao },
    tiposDisponiveis() {
      return Object.fromEntries(Object.entries(TIPOS_POS_VENDA).filter(([tipo]) =>
        this.motivos.some(({ tipos }) => tipos.includes(tipo))))
    },
    motivosPorTipo() {
      return this.motivos.filter(({ tipos }) => tipos.includes(this.valores.tipo))
    },
  },
  watch: {
    id: { immediate: true, handler: 'carregar' },
    'valores.tipo'() {
      if (!this.motivosPorTipo.some(({ id }) => id === this.valores.motivo)) this.valores.motivo = ''
    },
  },
  beforeDestroy() { if (this.controle) this.controle.abort() },
  methods: {
    descrever({ cor, tamanho, sku }) { return [cor, tamanho, sku].filter(Boolean).join(' · ') },
    async carregar() {
      if (this.simulacao) return
      if (this.controle) this.controle.abort()
      const controle = new AbortController()
      this.controle = controle
      this.carregando = true
      this.enviando = false
      this.erroConsulta = ''
      this.erro = ''
      this.tentativa = null
      this.valores = valoresIniciais()
      try {
        const dados = await this.$store.dispatch('posVenda/elegibilidade', { id: this.id, sinal: controle.signal })
        if (controle.signal.aborted) return
        this.motivos = dados.motivos
        this.itens = dados.itens.filter((item) => item.quantidadeDisponivel > 0).map((item) => ({
          ...item, quantidade: 0, variacaoSubstituicaoId: '',
        }))
      } catch (erro) {
        if (!controle.signal.aborted) this.erroConsulta = erro.message
      } finally {
        if (!controle.signal.aborted) this.carregando = false
      }
    },
    informarErro(mensagem) {
      this.erro = mensagem
      this.$nextTick(() => { if (this.$refs.erro) this.$refs.erro.focus() })
    },
    async enviar() {
      if (this.enviando) return
      const selecionados = this.itens.filter((item) => item.quantidade > 0)
      if (!selecionados.length) return this.informarErro('Informe a quantidade de pelo menos um item.')
      if (selecionados.some((item) => !Number.isInteger(item.quantidade) || item.quantidade > item.quantidadeDisponivel))
        return this.informarErro('Confira as quantidades disponíveis para cada item.')
      if (this.valores.tipo === 'troca' && selecionados.some((item) => !item.variacoes.some((variacao) =>
        variacao.id === item.variacaoSubstituicaoId && variacao.disponivel >= item.quantidade)))
        return this.informarErro('Escolha uma variação disponível para cada item da troca.')
      const dados = montarSolicitacao(this.valores, selecionados)
      const { id, controle } = this
      this.enviando = true
      this.erro = ''
      try {
        this.tentativa = prepararTentativa(this.tentativa, id, dados)
        const solicitacao = await this.$store.dispatch('posVenda/solicitar', { id, chave: this.tentativa.chave, dados })
        if (!controle.signal.aborted)
          await this.$router.replace({ name: 'minha-solicitacao-pos-venda', params: { id: solicitacao.id } })
      } catch (erro) {
        if (!controle.signal.aborted) this.informarErro(erro.message)
      } finally {
        if (!controle.signal.aborted) this.enviando = false
      }
    },
  },
}
</script>
