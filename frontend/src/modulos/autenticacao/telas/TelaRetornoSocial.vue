<template>
  <section class="recipiente py-12">
    <h1 class="titulo-pagina">Autenticação</h1>
    <p v-if="!erro" class="mt-3" role="status">Conferindo sua sessão…</p>
    <div v-else class="mt-3">
      <p role="alert">{{ erro }}</p>
      <button v-if="!$route.query.erro" type="button" class="botao mt-4" @click="concluir">Tentar novamente</button>
      <router-link :to="{ name: 'entrar' }" class="link-textual ml-3">Voltar à entrada</router-link>
    </div>
  </section>
</template>

<script>
import { destinoAposEntrar } from '@/nucleo/roteador/protecao'

export default {
  name: 'TelaRetornoSocial',
  data() { return { erro: '', destino: '' } },
  created() {
    try {
      this.destino = sessionStorage.getItem('malf-destino-social')
      sessionStorage.removeItem('malf-destino-social')
    } catch {
      this.destino = ''
    }
    this.concluir()
  },
  methods: {
    async concluir() {
      this.erro = ''
      if (this.$route.query.erro) {
        this.erro = 'A autenticação foi cancelada ou o provedor está indisponível. Volte à entrada para tentar novamente.'
        return
      }
      try {
        const sessao = await this.$store.dispatch('autenticacao/restaurar', true)
        if (!sessao) throw new Error('Não foi possível confirmar sua sessão.')
        await this.$store.dispatch('autenticacao/sincronizarCarrinho')
        if (this.$route.name === 'retorno-social') await this.$router.replace(destinoAposEntrar(this.$router, sessao, this.destino || '/conta'))
      } catch (erro) {
        this.erro = erro.message
      }
    },
  },
}
</script>
