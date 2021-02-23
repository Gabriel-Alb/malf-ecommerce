<template>
  <div class="estrutura-acesso mx-auto">
    <picture class="hidden md:block">
      <source media="(min-width: 768px)" :srcset="imagensColecao" sizes="50vw" />
      <img alt="Modelo em streetwear preto da MALF" class="imagem-acesso" width="1440" height="1440" />
    </picture>
    <div class="flex items-center justify-center px-5 py-10 sm:px-10 md:py-16">
      <div class="conteudo-acesso w-full">
        <router-link :to="{ name: 'inicio' }" class="link-textual mb-6">
          <IconeSeta class="seta-voltar-acesso" />
          <span>Voltar para a loja</span>
        </router-link>
        <h1 class="titulo-pagina mb-7">Entrar</h1>

        <form ref="formulario" class="grid gap-4" novalidate @submit.prevent="enviarFormulario">
          <div>
            <label class="block text-sm font-medium mb-2" for="acesso-email">E-mail</label>
            <input id="acesso-email" ref="email" v-model.trim="email" type="email" autocomplete="username"
              class="campo-formulario w-full" required placeholder="seu@email.com" :aria-invalid="Boolean(erros.email)"
              :aria-describedby="erros.email ? 'erro-acesso-email' : null" @input="limparErro('email')" />
            <p v-if="erros.email" id="erro-acesso-email" class="erro-acesso">{{ erros.email }}</p>
          </div>
          <div>
            <label class="block text-sm font-medium mb-2" for="acesso-senha">Senha</label>
            <div class="relative">
              <input id="acesso-senha" ref="senha" v-model="senha" :type="visivel ? 'text' : 'password'"
                autocomplete="current-password" class="campo-formulario campo-senha w-full" required
                :aria-invalid="Boolean(erros.senha)" :aria-describedby="erros.senha ? 'erro-acesso-senha' : null"
                @input="limparErro('senha')" />
              <button type="button" class="alternar-visibilidade-senha" @click="visivel = !visivel">
                {{ visivel ? 'Ocultar' : 'Mostrar' }}
              </button>
            </div>
            <p v-if="erros.senha" id="erro-acesso-senha" class="erro-acesso">{{ erros.senha }}</p>
          </div>

          <p v-if="erros.formulario" class="erro-acesso" role="alert">{{ erros.formulario }}</p>
          <button type="submit" class="botao w-full mt-2" :disabled="enviando || Boolean(provedorPendente)">{{ enviando
            ? 'Entrando…' : 'Entrar' }}
            <IconeSeta />
          </button>
        </form>

        <p v-if="aviso" class="mt-4 text-sm" role="status">{{ aviso }}</p>
        <div class="mt-4 flex flex-wrap gap-3 text-sm">
          <router-link :to="{ name: 'cadastro' }" class="link-textual">Criar conta</router-link>
          <router-link :to="{ name: 'recuperar-senha' }" class="link-textual">Esqueci a senha</router-link>
        </div>
        <div class="separador-social mt-6 mb-4 text-xs texto-suave">ou</div>
        <div class="grid gap-2" :aria-busy="Boolean(provedorPendente)">
          <button v-for="provedor in provedores" :key="provedor.id" type="button"
            class="botao botao--contorno acesso-social" :disabled="simulacao || enviando || Boolean(provedorPendente)"
            :aria-describedby="simulacao ? 'acesso-social-indisponivel' : null" @click="entrarCom(provedor.id)">
            <span class="acesso-social-logotipo" :class="{ 'acesso-social-logotipo--apple': provedor.id === 'apple' }">
              <img :src="provedor.logotipo" alt="" width="20" height="20" />
            </span>
            Continuar com {{ provedor.nome }}
          </button>
        </div>
        <p v-if="simulacao" id="acesso-social-indisponivel" class="mt-2 text-xs texto-suave">
          Google e Apple estão indisponíveis no modo demonstrativo.
        </p>
        <p v-if="provedorPendente" class="mt-2 text-sm" role="status">Redirecionando para {{ nomeProvedorPendente }}…
        </p>
        <p v-if="erroSocial" class="erro-acesso" role="alert">{{ erroSocial }}</p>
        <details v-if="$store.state.simulacao"
          class="demonstracao-acesso mt-6 pt-4 text-sm border-0 border-t border-solid borda-suave">
          <summary class="font-medium">Contas demonstrativas</summary>
          <div class="grid gap-2 mt-3">
            <button class="botao botao--contorno botao--compacto" type="button" :disabled="enviando"
              @click="preencherDemonstracao('cliente')">
              Preencher conta de cliente
            </button>
            <button class="botao botao--contorno botao--compacto" type="button" :disabled="enviando"
              @click="preencherDemonstracao('administrador')">
              Preencher conta de administrador
            </button>
          </div>
        </details>
      </div>
    </div>
  </div>
</template>

<script>
import IconeSeta from '@/compartilhado/componentes/IconeSeta.vue'
import imagemColecao from '@/recursos/imagens/colecao.jpg'
import imagemColecaoMenor from '@/recursos/imagens/colecao-640.jpg'
import logotipoGoogle from '@/recursos/imagens/autenticacao/google.png'
import logotipoApple from '@/recursos/imagens/autenticacao/apple.png'
import { destinoAposEntrar } from '@/nucleo/roteador/protecao'
import { emailValido } from '@/compartilhado/utilitarios/validacao'

export default {
  name: 'TelaEntrar',
  components: { IconeSeta },
  data() {
    return {
      imagensColecao: imagemColecaoMenor + ' 640w, ' + imagemColecao + ' 1440w',
      provedores: [
        { id: 'google', nome: 'Google', logotipo: logotipoGoogle },
        { id: 'apple', nome: 'Apple', logotipo: logotipoApple },
      ],
      email: '', senha: '', visivel: false, enviando: false, erros: {},
      provedorPendente: '', erroSocial: '',
    }
  },
  computed: {
    simulacao() { return this.$store.state.simulacao },
    nomeProvedorPendente() {
      const provedor = this.provedores.find(({ id }) => id === this.provedorPendente)
      return provedor ? provedor.nome : ''
    },
    aviso() { return this.$store.state.autenticacao.aviso || this.$store.state.autenticacao.erro },
  },
  mounted() { window.addEventListener('pageshow', this.restaurarBotoesSociais) },
  beforeDestroy() { window.removeEventListener('pageshow', this.restaurarBotoesSociais) },
  methods: {
    restaurarBotoesSociais(evento) {
      if (evento.persisted) this.provedorPendente = ''
    },
    async entrarCom(provedor) {
      if (this.simulacao || this.enviando || this.provedorPendente) return
      this.provedorPendente = provedor
      this.erroSocial = ''
      try {
        await this.$nextTick()
        const endereco = await this.$store.dispatch('autenticacao/iniciarSocial', provedor)
        const { destino, redirect } = this.$route.query
        try { sessionStorage.setItem('malf-destino-social', destino || redirect || '') } catch { /* O retorno tem destino padrão. */ }
        window.location.assign(endereco)
      } catch (erro) {
        this.erroSocial = erro.message || 'Não foi possível iniciar a autenticação.'
        this.provedorPendente = ''
      }
    },
    limparErro(campo) {
      this.$delete(this.erros, campo)
      this.$delete(this.erros, 'formulario')
    },
    async preencherDemonstracao(perfil) {
      this.erros = {}
      try {
        const { email, senha } = await this.$store.dispatch('autenticacao/obterCredenciaisDemonstracao', perfil)
        this.email = email
        this.senha = senha
        if (this.$refs.formulario) this.$refs.formulario.querySelector('button[type="submit"]').focus()
      } catch (erro) {
        this.$set(this.erros, 'formulario', erro.message)
      }
    },
    async enviarFormulario() {
      if (this.enviando || this.provedorPendente) return
      const erros = {}
      if (!emailValido(this.email)) erros.email = 'Informe um e-mail válido.'
      if (!this.senha.trim()) erros.senha = 'Informe sua senha.'
      this.erros = erros
      const primeiroErro = Object.keys(erros)[0]
      if (primeiroErro) {
        this.$refs[primeiroErro].focus()
        return
      }

      this.enviando = true
      try {
        const sessao = await this.$store.dispatch('autenticacao/entrar', { email: this.email, senha: this.senha })
        this.senha = ''
        if (this.$route.name === 'entrar') {
          const { destino, redirect: destinoLegado } = this.$route.query
          await this.$router.replace(destinoAposEntrar(this.$router, sessao, destino || destinoLegado))
        }
      } catch (erro) {
        this.$set(this.erros, 'formulario', erro.message)
      } finally {
        this.enviando = false
      }
    },
  },
}
</script>

<style scoped>
.estrutura-acesso {
  display: grid;
  max-width: 1600px;
}

.conteudo-acesso {
  max-width: 380px;
}

.seta-voltar-acesso {
  transform: rotate(180deg);
}

.campo-senha {
  padding-right: 92px;
}

.alternar-visibilidade-senha {
  position: absolute;
  top: 1px;
  bottom: 1px;
  right: 1px;
  padding-inline: 12px;
  border: 0;
  background: transparent;
  font-size: 13px;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.conteudo-acesso .campo-formulario[aria-invalid="true"] {
  border-color: #962626;
}

.erro-acesso {
  color: #962626;
  font-size: 13px;
  margin-top: 4px;
}

.separador-social {
  display: flex;
  align-items: center;
}

.separador-social::before,
.separador-social::after {
  content: '';
  flex: 1;
  border-top: 1px solid var(--cor-borda);
}

.separador-social::before {
  margin-right: 12px;
}

.separador-social::after {
  margin-left: 12px;
}

.acesso-social {
  position: relative;
  width: 100%;
  min-height: 44px;
  padding-inline: 38px;
}

.acesso-social:disabled {
  border-color: var(--cor-borda);
  cursor: not-allowed;
}

.acesso-social-logotipo {
  position: absolute;
  left: 12px;
  width: 20px;
  height: 20px;
  overflow: hidden;
  background: #fff;
}

.acesso-social-logotipo img {
  display: block;
  object-fit: contain;
}

.acesso-social-logotipo--apple img {
  transform: scale(2.15);
}

.demonstracao-acesso summary {
  width: max-content;
  max-width: 100%;
}

@media (min-width: 768px) {
  .estrutura-acesso {
    grid-template-columns: 1fr 1fr;
    min-height: min(700px, calc(100vh - 64px));
  }

  .imagem-acesso {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 550px;
    max-height: 760px;
    object-fit: cover;
    object-position: center 26%;
  }
}
</style>
