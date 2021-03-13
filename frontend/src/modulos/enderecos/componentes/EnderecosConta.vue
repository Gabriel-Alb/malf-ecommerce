<template>
  <section class="min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-lg font-medium">Meus endereços</h2>
      <button v-if="!formulario" type="button" class="botao botao--contorno botao--compacto" @click="abrir()">Novo
        endereço</button>
    </div>
    <p v-if="erro" class="mt-2 text-sm text-red-800" role="alert">{{ erro }}
      <button v-if="erroLista" type="button" class="link-textual border-0 bg-transparent p-0 underline"
        @click="carregar">Tentar novamente</button>
    </p>
    <p v-if="carregando" class="mt-2 text-sm texto-suave" role="status">Carregando endereços…</p>
    <p v-else-if="!enderecos.length && !erroLista && !formulario" class="mt-2 text-sm texto-suave">Você ainda não tem
      endereços cadastrados.</p>
    <article v-for="endereco in enderecos" :key="endereco.id"
      class="mt-3 border-0 border-t border-solid borda-suave py-3">
      <h3 class="font-medium break-words">{{ endereco.identificacao || endereco.destinatario }}<span
          v-if="endereco.principal" class="text-xs texto-suave"> · Principal</span></h3>
      <p v-if="endereco.identificacao" class="text-sm break-words">{{ endereco.destinatario }}</p>
      <p class="text-sm break-words">{{ endereco.rua }}, {{ endereco.numero }}<span v-if="endereco.complemento"> · {{
        endereco.complemento }}</span></p>
      <p class="text-sm texto-suave break-words">{{ endereco.bairro }} · {{ endereco.cidade }}/{{ endereco.estado }} ·
        {{ mascararCep(endereco.cep) }}</p>
      <div class="flex flex-wrap gap-3 mt-2 text-sm">
        <button type="button" class="link-textual border-0 bg-transparent p-0 underline" :disabled="enviando"
          @click="abrir(endereco)">Editar</button>
        <button v-if="!endereco.principal" type="button" class="link-textual border-0 bg-transparent p-0 underline"
          :disabled="enviando" @click="alterar('definirEnderecoPrincipal', endereco.id)">Definir como principal</button>
        <button v-if="confirmacao !== endereco.id" type="button"
          class="link-textual border-0 bg-transparent p-0 underline" :disabled="enviando"
          @click="confirmacao = endereco.id">Remover</button>
        <template v-else>
          <button type="button" class="link-textual border-0 bg-transparent p-0 text-red-800 underline"
            :disabled="enviando" @click="remover(endereco.id)">Confirmar remoção</button>
          <button type="button" class="link-textual border-0 bg-transparent p-0 underline" :disabled="enviando"
            @click="confirmacao = null">Cancelar remoção</button>
        </template>
      </div>
    </article>
    <form v-if="formulario" class="mt-4 superficie p-4" @submit.prevent="salvar">
      <h3 class="font-medium">{{ editando ? 'Editar endereço' : 'Novo endereço' }}</h3>
      <div class="mt-3 grid grid-cols-2 gap-3">
        <div v-for="campo in campos" :key="campo.chave" class="min-w-0" :class="{ 'col-span-2': campo.largo }">
          <label :for="'conta-endereco-' + campo.chave" class="block text-sm">{{ campo.rotulo }}</label>
          <input :id="'conta-endereco-' + campo.chave" :value="formulario[campo.chave]" :required="!campo.opcional"
            :maxlength="campo.limite" :autocomplete="campo.autocompletar"
            :inputmode="campo.chave === 'cep' ? 'numeric' : null" :aria-invalid="Boolean(errosCampos[campo.chave])"
            :aria-describedby="errosCampos[campo.chave] ? 'conta-erro-' + campo.chave : null"
            class="campo-formulario block w-full" @input="preencher(campo.chave, $event)" />
          <button v-if="campo.chave === 'cep'" type="button"
            class="link-textual mt-1 border-0 bg-transparent p-0 text-sm underline" :disabled="consultando || enviando"
            @click="consultar">{{ consultando ? 'Consultando…' : 'Consultar CEP' }}</button>
          <p v-if="errosCampos[campo.chave]" :id="'conta-erro-' + campo.chave" class="text-xs text-red-800">{{
            errosCampos[campo.chave] }}</p>
          <p v-if="campo.chave === 'cep' && avisoCep" class="text-xs texto-suave mt-1" role="status">{{ avisoCep }}</p>
        </div>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <button type="submit" class="botao botao--compacto" :disabled="enviando">Salvar endereço</button>
        <button type="button" class="botao botao--contorno botao--compacto" :disabled="enviando"
          @click="fechar">Cancelar</button>
      </div>
    </form>
  </section>
</template>

<script>
import { mascararCep } from '@/modulos/frete/utilitarios/frete'

const CAMPOS = [
  { chave: 'destinatario', rotulo: 'Destinatário', limite: 100, largo: true, autocompletar: 'shipping name' },
  { chave: 'identificacao', rotulo: 'Identificação (opcional)', limite: 60, largo: true, opcional: true },
  { chave: 'cep', rotulo: 'CEP', limite: 9, largo: true, autocompletar: 'shipping postal-code' },
  { chave: 'rua', rotulo: 'Logradouro', limite: 200, largo: true, autocompletar: 'shipping address-line1' },
  { chave: 'numero', rotulo: 'Número', limite: 30 },
  { chave: 'complemento', rotulo: 'Complemento', limite: 100, opcional: true },
  { chave: 'bairro', rotulo: 'Bairro', limite: 100, largo: true },
  { chave: 'cidade', rotulo: 'Cidade', limite: 100, autocompletar: 'shipping address-level2' },
  { chave: 'estado', rotulo: 'UF', limite: 2, autocompletar: 'shipping address-level1' },
]

export default {
  name: 'EnderecosConta',
  props: { nome: { type: String, required: true } },
  data() {
    return {
      campos: CAMPOS, formulario: null, editando: null, confirmacao: null, erro: '', erroLista: false,
      avisoCep: '', carregando: false, enviando: false, consultando: false, controle: null, errosCampos: {},
    }
  },
  computed: { enderecos() { return this.$store.state.usuarios.enderecos } },
  created() { this.carregar() },
  beforeDestroy() { this.cancelarCep() },
  methods: {
    mascararCep,
    async carregar() {
      this.carregando = true
      this.erro = ''
      this.erroLista = false
      try { await this.$store.dispatch('usuarios/listarEnderecos') } catch (erro) {
        this.erro = erro.message
        this.erroLista = true
      } finally { this.carregando = false }
    },
    abrir(endereco = { destinatario: this.nome }) {
      this.fechar()
      this.editando = endereco.id || null
      this.formulario = Object.fromEntries(CAMPOS.map(({ chave }) => [chave, endereco[chave] || '']))
      this.formulario.cep = mascararCep(this.formulario.cep)
    },
    fechar() {
      this.cancelarCep()
      this.formulario = null
      this.erro = ''
      this.errosCampos = {}
      this.confirmacao = null
    },
    cancelarCep() {
      if (this.controle) this.controle.abort()
      this.consultando = false
      this.avisoCep = ''
    },
    preencher(campo, evento) {
      if (campo === 'cep') {
        evento.target.value = mascararCep(evento.target.value)
        if (evento.target.value !== this.formulario.cep) this.cancelarCep()
      }
      this.formulario[campo] = evento.target.value
      this.$delete(this.errosCampos, campo)
    },
    async consultar() {
      if (this.consultando) return
      const controle = new AbortController()
      this.controle = controle
      this.consultando = true
      this.avisoCep = ''
      const anteriores = { ...this.formulario }
      try {
        const endereco = await this.$store.dispatch('usuarios/consultarCep', { cep: anteriores.cep, sinal: controle.signal })
        if (controle.signal.aborted) return
        for (const campo of ['rua', 'bairro', 'cidade', 'estado']) {
          if (this.formulario[campo] === anteriores[campo] && endereco[campo]) this.formulario[campo] = endereco[campo]
        }
        this.avisoCep = 'Confira os dados e complete o endereço.'
      } catch (erro) {
        if (!controle.signal.aborted) this.avisoCep = erro.message
      } finally {
        if (!controle.signal.aborted) this.consultando = false
      }
    },
    async alterar(acao, dados) {
      if (this.enviando) return false
      this.enviando = true
      this.erro = ''
      this.errosCampos = {}
      try {
        await this.$store.dispatch('usuarios/' + acao, dados)
        return true
      } catch (erro) {
        this.erro = erro.message
        this.errosCampos = erro.campos || {}
        return false
      } finally { this.enviando = false }
    },
    async salvar() {
      this.cancelarCep()
      const dados = { ...this.formulario }
      const acao = this.editando ? 'editarEndereco' : 'cadastrarEndereco'
      if (await this.alterar(acao, this.editando ? { id: this.editando, dados } : dados)) this.fechar()
    },
    async remover(id) {
      if (await this.alterar('removerEndereco', id)) {
        this.confirmacao = null
        if (this.editando === id) this.fechar()
      }
    },
  },
}
</script>
