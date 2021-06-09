<template>
  <section v-if="disponiveis.length || vinculados.length || erro" class="mt-6 max-w-sm space-y-3" aria-labelledby="titulo-identidades">
    <h3 id="titulo-identidades" class="text-base font-medium">Contas vinculadas</h3>
    <p v-if="erro" class="text-sm" role="alert">{{ erro }}
      <button v-if="!carregados" type="button" class="link-textual" @click="carregar">Tentar novamente</button>
    </p>
    <ul v-if="vinculados.length" class="text-sm">
      <li v-for="provedor in vinculados" :key="provedor">{{ nomes[provedor] }} · Vinculado</li>
    </ul>
    <form v-if="podeVincular && opcoes.length" class="space-y-3" :aria-busy="enviando" @submit.prevent="vincular">
      <p class="text-sm texto-suave">Confirme sua senha MALF para adicionar outra forma de entrar.</p>
      <label class="block text-sm">Provedor
        <select v-model="provedor" class="campo-formulario block w-full" required :disabled="enviando">
          <option disabled value="">Selecione</option>
          <option v-for="opcao in opcoes" :key="opcao" :value="opcao">{{ nomes[opcao] }}</option>
        </select>
      </label>
      <label class="block text-sm">Senha da MALF
        <input v-model="senha" class="campo-formulario block w-full" type="password"
          autocomplete="current-password" maxlength="72" required :disabled="enviando" />
      </label>
      <button type="submit" class="botao botao--compacto" :disabled="enviando || !provedor || !senha">
        {{ enviando ? 'Redirecionando…' : 'Vincular conta' }}
      </button>
    </form>
  </section>
</template>

<script>
export default {
  name: 'ContasVinculadas',
  data() {
    return {
      senha: '', provedor: '', erro: '', disponiveis: [], vinculados: [],
      podeVincular: false, carregados: false, enviando: false,
      nomes: { google: 'Google', apple: 'Apple' },
    }
  },
  computed: {
    opcoes() { return this.disponiveis.filter((provedor) => !this.vinculados.includes(provedor)) },
  },
  created() { this.carregar() },
  mounted() { window.addEventListener('pageshow', this.restaurar) },
  beforeDestroy() { window.removeEventListener('pageshow', this.restaurar) },
  methods: {
    restaurar(evento) {
      if (evento.persisted) this.enviando = false
    },
    async carregar() {
      this.erro = ''
      try {
        const [disponiveis, contas] = await Promise.all([
          this.$store.dispatch('autenticacao/provedoresSociais'),
          this.$store.dispatch('autenticacao/identidadesSociais'),
        ])
        this.disponiveis = disponiveis
        this.vinculados = contas.vinculados
        this.podeVincular = contas.podeVincular
        this.carregados = true
        this.$emit('carregadas', contas)
      } catch (erro) {
        this.erro = erro.message
      }
    },
    async vincular() {
      if (this.enviando) return
      this.enviando = true
      this.erro = ''
      try {
        const endereco = await this.$store.dispatch('autenticacao/vincularSocial', {
          provedor: this.provedor, senha: this.senha,
        })
        this.senha = ''
        try { sessionStorage.setItem('malf-destino-social', '/conta') } catch { /* Minha conta é o destino padrão. */ }
        window.location.assign(endereco)
      } catch (erro) {
        this.senha = ''
        this.erro = erro.message
        this.enviando = false
      }
    },
  },
}
</script>
