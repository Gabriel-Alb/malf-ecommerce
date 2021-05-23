<template>
  <section class="recipiente py-12">
    <h1 class="titulo-pagina">Autenticação</h1>
    <p v-if="!erro" class="mt-3" role="status">Conferindo sua sessão…</p>
    <div v-else class="mt-3">
      <p role="alert">{{ erro }}</p>
      <button v-if="!$route.query.erro" type="button" class="botao mt-4" @click="concluir">Tentar novamente</button>
      <router-link :to="{ name: destino === '/conta' ? 'conta' : 'entrar' }" class="link-textual ml-3">
        {{ destino === '/conta' ? 'Voltar à minha conta' : 'Voltar à entrada' }}
      </router-link>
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
        const mensagens = {
          cancelada: 'A autorização foi cancelada. Você pode tentar novamente.',
          vinculo: 'Entre com a senha da MALF e vincule o provedor em Minha conta.',
          indisponivel: 'O provedor de acesso está temporariamente indisponível.',
        }
        this.erro = mensagens[this.$route.query.erro] || 'Não foi possível validar o acesso. Tente novamente.'
        return
      }
      try {
        const sessao = await this.$store.dispatch('autenticacao/restaurar', true)
        if (!sessao) throw new Error('Não foi possível confirmar sua sessão.')
        await this.$store.dispatch('autenticacao/sincronizarCarrinho')
        const destino = this.$route.query.vinculada === '1' ? '/conta' : this.destino || '/conta'
        if (this.$route.name === 'retorno-social') await this.$router.replace(destinoAposEntrar(this.$router, sessao, destino))
      } catch (erro) {
        this.erro = erro.message
      }
    },
  },
}
</script>
