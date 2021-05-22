<template>
  <div v-if="provedores.length || erro" class="mt-6">
    <div v-if="provedores.length" class="separador-social mb-4 text-xs texto-suave">ou</div>
    <div v-if="provedores.length" class="grid gap-2" :aria-busy="Boolean(pendente)">
      <button v-for="provedor in provedores" :key="provedor.id" type="button"
        :class="['acesso-social', provedor.id === 'apple' ? 'acesso-apple' : 'acesso-google']"
        :aria-label="provedor.rotulo" :disabled="desabilitado || Boolean(pendente)"
        @click="entrar(provedor)">
        <img v-if="provedor.id === 'apple'" :src="provedor.imagem" alt="" width="296" height="44" />
        <template v-else>
          <img :src="provedor.imagem" alt="" width="18" height="18" />
          {{ provedor.rotulo }}
        </template>
      </button>
    </div>
    <p v-if="provedores.length" class="mt-2 text-xs texto-suave">Se este for seu primeiro acesso, criaremos sua conta.</p>
    <p v-if="pendente" class="mt-2 text-sm" role="status">Redirecionando para {{ pendente }}…</p>
    <p v-if="erro" class="mt-2 text-sm text-red-800" role="alert">{{ erro }}</p>
  </div>
</template>

<script>
import google from '@/recursos/imagens/autenticacao/google.png'
import apple from '@/recursos/imagens/autenticacao/entrar-apple.png'

export default {
  name: 'BotoesAcessoSocial',
  props: { desabilitado: Boolean },
  data() { return { provedores: [], pendente: '', erro: '' } },
  created() { this.carregar() },
  mounted() { window.addEventListener('pageshow', this.restaurar) },
  beforeDestroy() { window.removeEventListener('pageshow', this.restaurar) },
  methods: {
    async carregar() {
      if (this.$store.state.simulacao) return
      try {
        const disponiveis = await this.$store.dispatch('autenticacao/provedoresSociais')
        this.provedores = [
          { id: 'google', nome: 'Google', rotulo: 'Continuar com o Google', imagem: google },
          { id: 'apple', nome: 'Apple', rotulo: 'Iniciar sessão com a Apple', imagem: apple },
        ].filter(({ id }) => disponiveis.includes(id))
      } catch {
        this.erro = 'Não foi possível consultar as opções de acesso social.'
      }
    },
    restaurar(evento) {
      if (evento.persisted) {
        this.pendente = ''
        this.$emit('pendente', false)
      }
    },
    async entrar(provedor) {
      if (this.desabilitado || this.pendente) return
      this.erro = ''
      this.pendente = provedor.nome
      this.$emit('pendente', true)
      try {
        const endereco = await this.$store.dispatch('autenticacao/iniciarSocial', provedor.id)
        const { destino, redirect } = this.$route.query
        try { sessionStorage.setItem('malf-destino-social', destino || redirect || '') } catch { /* Minha conta é o destino padrão. */ }
        window.location.assign(endereco)
      } catch (erro) {
        this.erro = erro.message
        this.pendente = ''
        this.$emit('pendente', false)
      }
    },
  },
}
</script>

<style scoped>
.separador-social {
  display: flex;
  align-items: center;
  gap: 12px;
}

.separador-social::before,
.separador-social::after {
  content: '';
  flex: 1;
  border-top: 1px solid var(--cor-borda);
}

.acesso-social {
  width: 100%;
  max-width: 296px;
  min-height: 44px;
  justify-self: center;
  background: #fff;
  border-radius: 4px;
}

.acesso-social:disabled {
  opacity: .6;
  cursor: not-allowed;
}

.acesso-google {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 0 12px;
  border: 1px solid #747775;
  color: #1f1f1f;
  font: 500 14px/20px "Google Sans", Arial, sans-serif;
}

.acesso-apple {
  border: 0;
  padding: 0;
}

.acesso-apple img {
  display: block;
  width: 100%;
  height: auto;
}
</style>
