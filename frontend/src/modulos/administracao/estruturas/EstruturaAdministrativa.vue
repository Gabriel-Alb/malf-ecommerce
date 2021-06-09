<template>
  <div class="estrutura-administrativa" @keydown.esc="fecharPeloTeclado">
    <div class="barra-administrativa-movel">
      <button ref="menu" type="button" class="botao-menu-administrativo" aria-controls="barra-lateral-administrativa"
        :aria-expanded="String(menuAberto)" :aria-label="menuAberto ? 'Fechar menu' : 'Abrir menu'"
        @click="alternarMenu">
        <IconeNavegacao :nome="menuAberto ? 'fechar' : 'menu'" />
      </button>
      <router-link :to="{ name: 'visao-geral-administrativa' }" class="logotipo"
        aria-label="MALF — Administração">MALF</router-link>
      <router-link :to="{ name: 'notificacoes-administrativas' }" class="botao-menu-administrativo relative"
        :aria-label="naoLidas ? 'Notificações, ' + naoLidas + ' não lidas' : 'Notificações'">
        <IconeNavegacao nome="sino" />
        <span v-if="naoLidas" class="ponto-notificacao-movel" aria-hidden="true"></span>
      </router-link>
    </div>
    <div v-if="menuAberto" class="fundo-menu-administrativo" aria-hidden="true" @click="fecharMenu"></div>

    <aside id="barra-lateral-administrativa" class="barra-lateral-administrativa flex flex-col"
      :class="{ 'barra-lateral-administrativa--aberta': menuAberto }">
      <div class="marca-administracao">
        <router-link :to="{ name: 'visao-geral-administrativa' }" class="logotipo"
          aria-label="MALF — Administração">MALF</router-link>
        <p class="mt-2 text-xs">Administração</p>
      </div>
      <nav aria-label="Administração" class="navegacao-administrativa grid gap-1">
        <router-link v-for="atalho in atalhos" :key="atalho.rota" :to="{ name: atalho.rota }"
          class="link-navegacao-administrativa"
          :class="{ 'link-navegacao-administrativa--ativo': rotaAtiva === atalho.rota }"
          :aria-current="rotaAtiva === atalho.rota ? 'page' : null" @click.native="fecharMenu">
          <IconeNavegacao :nome="atalho.icone" />
          <span>{{ atalho.rotulo }}</span>
          <span v-if="atalho.icone === 'sino' && naoLidas" class="contador-nao-lidas ml-auto"
            :aria-label="naoLidas + ' não lidas'">
            {{ naoLidas }}
          </span>
        </router-link>
        <router-link :to="{ name: 'inicio' }" class="link-navegacao-administrativa link-loja"
          @click.native="fecharMenu">
          <IconeNavegacao nome="loja" />
          <span>Voltar para a loja</span>
        </router-link>
      </nav>

      <div class="perfil-administrativo mt-auto">
        <div v-if="sessao" class="flex items-center gap-3 mb-3 px-2">
          <div class="icone-perfil-administrativo" aria-hidden="true">
            <IconeNavegacao nome="conta" />
          </div>
          <div class="min-w-0">
            <p class="text-sm font-medium">{{ sessao.nome }}</p>
            <p class="funcao-perfil-administrativo text-xs">Administrador</p>
          </div>
        </div>
        <p v-if="erroSessao" class="px-2 mb-2 text-sm" role="alert">{{ erroSessao }}</p>
        <button type="button" class="link-navegacao-administrativa w-full" :disabled="saindo" @click="encerrarSessao">
          <IconeNavegacao nome="sair" />
          <span>Sair</span>
        </button>
      </div>
    </aside>

    <div ref="conteudo" class="conteudo-administrativo" tabindex="-1">
      <p v-if="carregando" class="estado-vazio-administrativo painel-administrativo" role="status">Carregando dados da
        administração…</p>
      <section v-else-if="erroCarregamento" class="painel-administrativo p-4">
        <p class="erro-campo-administrativo mb-4" role="alert">{{ erroCarregamento }}</p>
        <button type="button" class="botao botao--contorno" @click="tentarNovamente">Tentar novamente</button>
      </section>
      <router-view v-else :key="$route.path" :registro="registro" />
    </div>
  </div>
</template>

<script>
import { mapGetters, mapState } from 'vuex'
import IconeNavegacao from '@/compartilhado/componentes/IconeNavegacao.vue'
import '@/recursos/estilos/administracao.css'

const ATALHOS = [
  { rota: 'visao-geral-administrativa', icone: 'visaoGeral', rotulo: 'Visão geral' },
  { rota: 'adicionar-produto', icone: 'adicionar', rotulo: 'Adicionar produto' },
  { rota: 'produtos-administrativos', icone: 'produtos', rotulo: 'Produtos cadastrados' },
  { rota: 'categorias-administrativas', icone: 'produtos', rotulo: 'Categorias' },
  { rota: 'cupons-administrativos', icone: 'adicionar', rotulo: 'Cupons', somenteApi: true },
  { rota: 'pedidos-administrativos', icone: 'pedidos', rotulo: 'Vendas e pedidos' },
  { rota: 'expedicao-administrativa', icone: 'pedidos', rotulo: 'Expedição', somenteApi: true },
  { rota: 'pos-venda-administrativo', icone: 'pedidos', rotulo: 'Trocas e devoluções', somenteApi: true },
  { rota: 'financeiro-administrativo', icone: 'pedidos', rotulo: 'Financeiro', somenteApi: true },
  { rota: 'notificacoes-administrativas', icone: 'sino', rotulo: 'Notificações' },
]

export default {
  name: 'EstruturaAdministrativa',
  components: { IconeNavegacao },
  data() {
    return { menuAberto: false, saindo: false, erroSessao: '', registro: null, carregandoRegistro: false, erroRegistro: '' }
  },
  computed: {
    ...mapState('autenticacao', ['sessao']),
    atalhos() { return ATALHOS.filter((atalho) => !atalho.somenteApi || !this.$store.state.simulacao) },
    carregando() {
      if (this.$store.state.simulacao) return this.$store.state.produtos.carregando
      if (this.rotaVisaoGeral) {
        const { painel, erro } = this.$store.state.administracao
        return !painel && !erro
      }
      return this.carregandoRegistro
    },
    erroCarregamento() {
      if (this.$store.state.simulacao) return this.$store.state.produtos.erro
      return this.rotaVisaoGeral ? this.$store.state.administracao.erro : this.erroRegistro
    },
    rotaVisaoGeral() { return this.$route.name === 'visao-geral-administrativa' },
    ...mapGetters('notificacoes', { naoLidas: 'quantidadeNaoLidas' }),
    rotaAtiva() {
      return this.$route.meta.navegacao || this.$route.name
    },
  },
  created() { this.$store.dispatch('administracao/carregar', true) },
  beforeDestroy() { if (this.controleRegistro) this.controleRegistro.abort() },
  watch: {
    '$route.path': {
      immediate: true,
      handler() {
        this.menuAberto = false
        this.carregarRegistro()
      },
    },
  },
  methods: {
    alternarMenu() {
      this.menuAberto = !this.menuAberto
    },
    fecharMenu() {
      if (!this.menuAberto) return
      this.menuAberto = false
      this.$refs.menu.focus()
    },
    fecharPeloTeclado(evento) {
      if (evento.defaultPrevented || !this.menuAberto) return
      this.fecharMenu()
    },
    tentarNovamente() {
      if (this.$route.meta.colecao && !this.$store.state.simulacao) return this.carregarRegistro()
      return this.$store.dispatch('administracao/carregar', true)
    },
    async carregarRegistro() {
      if (this.controleRegistro) this.controleRegistro.abort()
      this.registro = null
      this.erroRegistro = ''
      const { colecao } = this.$route.meta
      this.carregandoRegistro = Boolean(colecao && !this.$store.state.simulacao)
      if (!this.carregandoRegistro) return

      const controle = new AbortController()
      this.controleRegistro = controle
      try {
        const registro = await this.$store.dispatch('administracao/consultar', {
          colecao, id: this.$route.params.id, sinal: controle.signal,
        })
        if (!controle.signal.aborted) this.registro = registro
      } catch (erro) {
        if (!controle.signal.aborted && erro.estadoHttp !== 404) this.erroRegistro = erro.message
      } finally {
        if (!controle.signal.aborted) this.carregandoRegistro = false
      }
    },
    async encerrarSessao() {
      if (this.saindo) return
      this.saindo = true
      this.erroSessao = ''
      try {
        await this.$store.dispatch('autenticacao/sair')
      } catch (erro) {
        this.erroSessao = erro.message
      } finally {
        this.saindo = false
      }
    },
  },
}
</script>
