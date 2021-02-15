<template>
  <div id="aplicacao">
    <a class="link-pular-conteudo" href="#conteudo" @click.prevent="focarConteudo">Pular para o conteúdo</a>
    <CabecalhoLoja v-if="!administrador" />
    <main id="conteudo" ref="conteudo" tabindex="-1">
      <div v-if="erroCarregamentoRota" class="recipiente py-12">
        <p role="alert">{{ erroCarregamentoRota.mensagem }}</p>
        <button type="button" class="botao botao--contorno mt-4" @click="recarregarPagina">Recarregar página</button>
      </div>
      <router-view v-else />
    </main>
    <RodapeLoja v-if="!administrador" />
  </div>
</template>

<script>
import CabecalhoLoja from '@/compartilhado/estruturas/CabecalhoLoja.vue'
import RodapeLoja from '@/compartilhado/estruturas/RodapeLoja.vue'
import { rotaExigeAdministracao } from '@/nucleo/roteador/protecao'

export default {
  name: 'Aplicacao',
  components: { CabecalhoLoja, RodapeLoja },
  computed: {
    erroCarregamentoRota() { return this.$store.state.erroCarregamentoRota },
    administrador() {
      return rotaExigeAdministracao(this.$route)
    },
  },
  methods: {
    recarregarPagina() {
      const { caminho } = this.erroCarregamentoRota
      if (caminho) window.history.replaceState(window.history.state, '', this.$router.resolve(caminho).href)
      window.location.reload()
    },
    focarConteudo() {
      this.$refs.conteudo.focus()
      this.$refs.conteudo.scrollIntoView()
    },
  },
}
</script>
