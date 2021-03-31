<template>
  <section>
    <header class="cabecalho-pagina-administrativa">
      <div>
        <h1 class="titulo-pagina">Notificações</h1>
        <p class="mt-2 text-sm texto-suave" aria-live="polite">{{ quantidadeNaoLidas }} {{ quantidadeNaoLidas === 1 ?
          'notificação não lida' : 'notificações não lidas' }}.</p>
      </div>
      <button v-if="quantidadeNaoLidas" type="button" class="botao botao--contorno" :disabled="marcando"
        @click="marcarTodasComoLidas">Marcar todas como lidas</button>
    </header>
    <p v-if="erro" class="erro-campo-administrativo mb-4" role="alert">{{ erro }}</p>

    <div class="painel-administrativo">
      <div class="cabecalho-painel-administrativo">
        <label class="flex items-center gap-2 text-sm">
          <input v-model="somenteNaoLidas" type="checkbox" />
          Apenas não lidas
        </label>
      </div>
      <ul v-if="itensDaPagina.length" class="m-0 p-0 list-none">
        <li v-for="item in itensDaPagina" :key="item.id" class="linha-lista-administrativa linha-notificacao">
          <div>
            <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <h2 class="text-base font-medium">{{ item.titulo }}</h2>
              <span v-if="!item.lida" class="indicador-administrativo">Não lida</span>
            </div>
            <p class="mt-1 text-sm texto-suave">{{ item.mensagem }}</p>
            <time :datetime="item.criadoEm" class="block mt-2 text-xs texto-suave">{{
              formatarDataAdministrativa(item.criadoEm, true) }}</time>
          </div>
          <div class="acoes-linha-administrativa">
            <router-link v-if="obterRotaDestino(item)" :to="obterRotaDestino(item)" class="link-administrativo"
              @click.native="marcarComoLida(item)">
              {{ item.tipoDestino === 'pedido' ? 'Ver pedido' : 'Ver produto' }}
            </router-link>
            <button v-if="!item.lida" type="button" class="link-administrativo" :disabled="marcando"
              @click="marcarComoLida(item)">Marcar como lida</button>
          </div>
        </li>
      </ul>
      <p v-else-if="!carregandoColecao && !erroColecao" class="estado-vazio-administrativo">{{ somenteNaoLidas ?
        'Nenhuma notificação não lida.' : 'Nenhuma notificação.' }}</p>
      <PaginacaoAdministrativa :pagina="pagina" :ultima-pagina="ultimaPagina" :carregando="carregandoColecao"
        :erro="erroColecao" @navegar="irParaPagina" @recarregar="carregarColecao()" />
    </div>
  </section>
</template>

<script>
import PaginacaoAdministrativa from '@/modulos/administracao/componentes/PaginacaoAdministrativa.vue'
import { criarColecaoAdministrativa } from '@/modulos/administracao/utilitarios/colecao-administrativa'
import { mapGetters } from 'vuex'
import { formatarDataAdministrativa } from '@/compartilhado/utilitarios/formatacao'

const ROTAS_DESTINO = { produto: 'detalhes-produto-administrativo', pedido: 'detalhes-pedido' }

export default {
  name: 'TelaNotificacoesAdministrativas',
  mixins: [criarColecaoAdministrativa('notificacoes')],
  components: { PaginacaoAdministrativa },
  data() { return { somenteNaoLidas: false, erro: '', marcando: false } },
  computed: {
    ...mapGetters('notificacoes', ['quantidadeNaoLidas']),
    ...mapGetters({ produtoPorId: 'produtos/administrativoPorId', pedidoPorId: 'pedidos/porId' }),
    filtrosColecao() { return { somenteNaoLidas: this.somenteNaoLidas || undefined } },
    itensDemonstracao() {
      return this.$store.state.notificacoes.itens.filter((item) => !this.somenteNaoLidas || !item.lida)
    },
  },
  created() { this.colecaoAtiva = true },
  beforeDestroy() { this.colecaoAtiva = false },
  methods: {
    formatarDataAdministrativa,
    obterRotaDestino({ tipoDestino, destinoId }) {
      if (!this.simulacao) return ROTAS_DESTINO[tipoDestino] && { name: ROTAS_DESTINO[tipoDestino], params: { id: destinoId } }
      const existe = (tipoDestino === 'produto' && this.produtoPorId(destinoId)) ||
        (tipoDestino === 'pedido' && this.pedidoPorId(destinoId))
      return existe ? { name: ROTAS_DESTINO[tipoDestino], params: { id: destinoId } } : null
    },
    marcarComoLida(item) {
      if (!item.lida) return this.marcar('notificacoes/marcarComoLida', item.id)
    },
    marcarTodasComoLidas() {
      return this.marcar('notificacoes/marcarTodasComoLidas')
    },
    async marcar(acao, id) {
      if (this.marcando) return
      this.erro = ''
      this.marcando = true
      try {
        await this.$store.dispatch(acao, id)
        if (this.colecaoAtiva) this.carregarColecao()
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.marcando = false
      }
    },
  },
}
</script>

<style scoped>
.linha-notificacao {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px 20px;
}

input {
  accent-color: #151515;
}
</style>
