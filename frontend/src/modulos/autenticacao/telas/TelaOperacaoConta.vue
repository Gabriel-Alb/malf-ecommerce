<template>
  <section class="recipiente pt-8 pb-14">
    <div class="mx-auto max-w-lg">
      <h1 class="titulo-pagina">{{ operacao.titulo }}</h1>
      <p v-if="$store.state.simulacao" class="mt-3 text-sm texto-suave">Demonstração. Contas criadas aqui duram enquanto
        esta aba estiver aberta.</p>
      <form class="mt-6 space-y-4" @submit.prevent="enviar">
        <fieldset :disabled="enviando || provedorPendente" class="m-0 space-y-4 border-0 p-0">
          <div v-for="campo in operacao.campos" :key="campo.id">
            <label :for="'conta-' + campo.id" class="block text-sm font-medium">{{ campo.rotulo }}</label>
            <input :id="'conta-' + campo.id" v-model="valores[campo.id]" :type="campo.tipo || 'text'"
              :autocomplete="campo.autocompletar" :minlength="campo.minimo" :maxlength="campo.maximo || 256" required
              class="campo-formulario mt-1 w-full" />
          </div>
        </fieldset>
        <p v-if="mensagem" role="status">{{ mensagem }}</p>
        <p v-if="erro" class="text-sm text-red-800" role="alert">{{ erro }}</p>
        <button type="submit" class="botao" :disabled="enviando || provedorPendente || Boolean(mensagem)">{{ enviando ? 'Enviando…' :
          operacao.acao }}</button>
        <router-link :to="{ name: 'entrar' }" class="link-textual ml-3">Ir para entrada</router-link>
        <router-link v-if="$store.state.simulacao && mensagem && $route.name === 'recuperar-senha'"
          :to="{ name: 'redefinir-senha' }" class="link-textual ml-3">Redefinir na demonstração</router-link>
        <router-link v-if="$store.state.simulacao && mensagem && $route.name === 'cadastro'"
          :to="{ name: 'verificar-email' }" class="link-textual ml-3">Verificar na demonstração</router-link>
      </form>
      <BotoesAcessoSocial v-if="$route.name === 'cadastro'" :desabilitado="enviando" @pendente="provedorPendente = $event" />
    </div>
  </section>
</template>

<script>
import BotoesAcessoSocial from '@/modulos/autenticacao/componentes/BotoesAcessoSocial.vue'

const NOME = { id: 'nome', rotulo: 'Nome', autocompletar: 'name', maximo: 100 }
const EMAIL = { id: 'email', rotulo: 'E-mail', tipo: 'email', autocompletar: 'email', maximo: 254 }
const SENHA = { id: 'senha', rotulo: 'Nova senha', tipo: 'password', autocompletar: 'new-password', minimo: 8, maximo: 128 }
const CONFIRMACAO_SENHA = { ...SENHA, id: 'confirmacaoSenha', rotulo: 'Confirmar nova senha' }
const CODIGO = { id: 'codigo', rotulo: 'Código', autocompletar: 'one-time-code' }
const OPERACOES = {
  cadastro: { titulo: 'Criar conta', acao: 'Cadastrar', servico: 'cadastrar', campos: [NOME, EMAIL, SENHA, CONFIRMACAO_SENHA], sucesso: 'Solicitação de cadastro recebida. Se o envio estiver disponível, você poderá receber um link de verificação.' },
  'recuperar-senha': { titulo: 'Recuperar senha', acao: 'Solicitar recuperação', servico: 'recuperar', campos: [EMAIL], sucesso: 'Se este e-mail estiver associado a uma conta, a solicitação de recuperação será processada.' },
  'redefinir-senha': { titulo: 'Redefinir senha', acao: 'Salvar nova senha', servico: 'redefinir', campos: [CODIGO, SENHA], sucesso: 'Senha redefinida. Você já pode entrar.' },
  'verificar-email': { titulo: 'Verificar e-mail', acao: 'Verificar', servico: 'verificar', campos: [CODIGO], sucesso: 'E-mail verificado.' },
}

export default {
  name: 'TelaOperacaoConta',
  components: { BotoesAcessoSocial },
  data() { return { valores: {}, enviando: false, erro: '', mensagem: '', revisao: 0, provedorPendente: false } },
  computed: {
    operacao() { return OPERACOES[this.$route.name] },
  },
  watch: {
    $route: {
      immediate: true,
      handler(rota, anterior) {
        if (!anterior || rota.name !== anterior.name) {
          this.revisao += 1
          this.valores = Object.fromEntries(this.operacao.campos.map(({ id }) => [id, '']))
          this.erro = ''
          this.mensagem = ''
          this.enviando = false
          this.provedorPendente = false
        }
        if (typeof rota.query.codigo === 'string' && this.operacao.campos.includes(CODIGO)) {
          this.valores.codigo = rota.query.codigo
          this.$router.replace({ name: rota.name }, () => { })
        }
      },
    },
  },
  methods: {
    async enviar() {
      if (this.enviando || this.mensagem || this.provedorPendente) return
      const revisao = this.revisao
      this.enviando = true
      this.erro = ''
      try {
        const dados = Object.fromEntries(Object.entries(this.valores).map(([id, valor]) => [id, ['senha', 'confirmacaoSenha'].includes(id) ? valor : valor.trim()]))
        if ('confirmacaoSenha' in dados && dados.senha !== dados.confirmacaoSenha) {
          this.erro = 'As senhas devem ser iguais.'
          return
        }
        const resultado = await this.$store.dispatch('autenticacao/' + this.operacao.servico, dados)
        if (revisao !== this.revisao) return
        this.mensagem = resultado && resultado.mensagem || this.operacao.sucesso
        if ('senha' in this.valores) this.valores.senha = ''
        if ('confirmacaoSenha' in this.valores) this.valores.confirmacaoSenha = ''
      } catch (erro) {
        if (revisao === this.revisao) this.erro = erro.message
      } finally {
        if (revisao === this.revisao) this.enviando = false
      }
    },
  },
}
</script>
