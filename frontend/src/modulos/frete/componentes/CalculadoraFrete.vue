<template>
  <section>
    <h2 class="text-sm font-medium">Frete pelos Correios</h2>
    <label v-if="enderecos.length" class="block mt-2 text-xs texto-suave">
      Endereço de entrega
      <select :value="enderecoId" class="campo-formulario block w-full mt-1" @change="selecionarEndereco">
        <option value="">Informar CEP</option>
        <option v-for="endereco in enderecos" :key="endereco.id" :value="endereco.id">
          {{ endereco.identificacao || endereco.rua + ', ' + endereco.numero }} · {{ mascararCep(endereco.cep) }}{{
            endereco.principal ? ' · Principal' : '' }}
        </option>
      </select>
    </label>
    <form class="flex items-end gap-2 mt-2" novalidate @submit.prevent="calcular">
      <label class="block flex-1 min-w-0 text-xs texto-suave">
        CEP
        <input :value="cepFormatado" type="text" inputmode="numeric" autocomplete="postal-code" placeholder="00000-000"
          :aria-invalid="Boolean(erro)" :aria-describedby="erro ? idErro : null"
          class="campo-formulario block w-full mt-1" :readonly="Boolean(enderecoId)" @input="atualizarCep" />
      </label>
      <button type="submit" :disabled="carregando || selecionando || desabilitado"
        class="botao botao--contorno botao--compacto flex-shrink-0">
        {{ carregando ? 'Calculando…' : 'Calcular frete' }}
      </button>
    </form>

    <p v-if="erro" :id="idErro" role="alert" class="mt-2 text-xs text-red-700">{{ erro }}</p>
    <p v-if="carregando" role="status" class="sr-only">Calculando opções de entrega.</p>

    <p v-if="selecionando" role="status" class="sr-only">Conferindo a modalidade de entrega.</p>
    <fieldset v-if="cotacaoVisivel && selecionavel" class="m-0 mt-3 p-0 border-0 min-w-0">
      <legend class="mb-1 text-xs texto-suave">Modalidade de entrega</legend>
      <label v-for="opcao in cotacaoVisivel.opcoes" :key="opcao.codigo"
        class="opcao-frete flex items-center gap-2 border-0 border-t border-solid borda-suave px-2 py-2 text-sm cursor-pointer"
        :class="{ superficie: opcao.codigo === codigoExibido }">
        <input type="radio" :disabled="carregando || desabilitado" :name="idErro + '-opcao'" :value="opcao.codigo"
          :checked="opcao.codigo === codigoExibido" @change="selecionarOpcao(opcao.codigo)" />
        <span class="flex-1">{{ opcao.nome }} <small class="ml-1 text-xs texto-suave">{{ prazoEntrega(opcao.dias)
            }}</small></span>
        <span class="whitespace-nowrap tabular-nums">{{ formatarPreco(opcao.preco) }}</span>
      </label>
    </fieldset>

    <ul v-else-if="cotacaoVisivel" aria-label="Opções de entrega" class="grid grid-cols-2 gap-2 m-0 mt-3 p-0 list-none">
      <li v-for="opcao in cotacaoVisivel.opcoes" :key="opcao.codigo" class="min-w-0 superficie px-3 py-2 text-xs">
        <div class="flex flex-wrap justify-between gap-x-2 font-medium">
          <span>{{ opcao.nome }}</span>
          <span class="whitespace-nowrap tabular-nums">{{ formatarPreco(opcao.preco) }}</span>
        </div>
        <p class="mt-1 texto-suave">{{ prazoEntrega(opcao.dias) }}</p>
      </li>
    </ul>
  </section>
</template>

<script>
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { prazoEntrega, cepValido, mascararCep, selecionarFrete } from '../utilitarios/frete'
import { somenteDigitos } from '@/compartilhado/utilitarios/validacao'

export default {
  name: 'CalculadoraFrete',
  props: {
    cotacao: { type: Object, default: null },
    selecionavel: Boolean,
    produtoId: { type: [String, Number], default: null },
    variacaoId: { type: [String, Number], default: null },
    tamanho: { type: String, default: '' },
    enderecos: { type: Array, default: () => [] },
    contexto: { type: String, default: '' },
    desabilitado: Boolean,
  },
  data() {
    return {
      cepFormatado: this.cotacao ? mascararCep(this.cotacao.cep) : '',
      carregando: false,
      selecionando: false,
      codigoPendente: null,
      enderecoId: this.cotacao && this.cotacao.enderecoId || '',
      expiracao: null,
      erro: '',
      idSolicitacao: 0,
      controle: null,
    }
  },
  computed: {
    cep() {
      return somenteDigitos(this.cepFormatado)
    },
    idErro() {
      return (this.selecionavel ? 'carrinho' : 'produto') + '-erro-frete'
    },
    codigoExibido() {
      return this.codigoPendente || (this.cotacaoVisivel && this.cotacaoVisivel.codigoSelecionado)
    },
    cotacaoVisivel() {
      return this.cotacao && this.cotacao.cep === this.cep ? this.cotacao : null
    },
  },
  watch: {
    cotacao: {
      immediate: true,
      handler(cotacao, anterior) {
        clearTimeout(this.expiracao)
        if (!cotacao) {
          if (anterior && anterior.expiraEm && Date.parse(anterior.expiraEm) <= Date.now()) {
            this.erro = 'A cotação venceu. Calcule o frete novamente.'
          }
          return
        }
        this.cepFormatado = mascararCep(cotacao.cep)
        if (!this.selecionavel && cotacao.expiraEm) this.expiracao = setTimeout(() => {
          this.$emit('alterar', null)
        }, Math.max(0, Date.parse(cotacao.expiraEm) - Date.now()))
      },
    },
    contexto() { this.invalidar() },
    enderecos(lista) {
      const selecionado = lista.find((item) => String(item.id) === String(this.enderecoId))
      if (this.enderecoId && !selecionado) {
        this.enderecoId = ''
        this.invalidar()
      } else if (selecionado && selecionado.cep !== this.cep) {
        this.cepFormatado = mascararCep(selecionado.cep)
        this.invalidar()
      }
    },
  },
  beforeDestroy() {
    clearTimeout(this.expiracao)
    if (this.controle) this.controle.abort()
    this.idSolicitacao += 1
  },
  methods: {
    prazoEntrega,
    formatarPreco,
    mascararCep,
    invalidar() {
      this.carregando = false
      this.selecionando = false
      this.codigoPendente = null
      this.erro = ''
      this.idSolicitacao += 1
      if (this.controle) this.controle.abort()
      if (this.cotacao) this.$emit('alterar', null)
    },
    selecionarEndereco(evento) {
      this.enderecoId = evento.target.value
      const endereco = this.enderecos.find((item) => String(item.id) === this.enderecoId)
      this.cepFormatado = endereco ? mascararCep(endereco.cep) : ''
      this.invalidar()
    },
    atualizarCep(evento) {
      const valor = mascararCep(evento.target.value)
      evento.target.value = valor
      if (valor === this.cepFormatado) return

      this.cepFormatado = valor
      this.invalidar()
    },
    async calcular() {
      if (this.carregando || this.selecionando || this.desabilitado) return
      this.erro = ''

      const cep = this.cep
      if (!cepValido(cep)) {
        this.erro = 'Informe um CEP válido com 8 dígitos.'
        return
      }

      const idSolicitacao = ++this.idSolicitacao
      this.carregando = true
      try {
        this.controle = new AbortController()
        const { id, opcoes, expiraEm } = await this.$store.dispatch('fretes/cotar', {
          cep, produtoId: this.produtoId, variacaoId: this.variacaoId, tamanho: this.tamanho,
          enderecoId: this.enderecoId || undefined, sinal: this.controle.signal,
        })
        if (idSolicitacao !== this.idSolicitacao) return

        const codigo = this.cotacaoVisivel && this.cotacaoVisivel.codigoSelecionado
        const cotacao = this.$store.state.simulacao ? selecionarFrete(cep, opcoes, codigo) : { cep, opcoes, codigoSelecionado: null }
        this.$emit('alterar', { ...cotacao, id, expiraEm, enderecoId: this.enderecoId })
      } catch (erro) {
        if (idSolicitacao === this.idSolicitacao) {
          if (this.cotacao) this.$emit('alterar', null)
          this.erro = erro.message
        }
      } finally {
        if (idSolicitacao === this.idSolicitacao) this.carregando = false
      }
    },
    async selecionarOpcao(codigoSelecionado) {
      const cotacao = this.cotacaoVisivel
      if (!cotacao || this.carregando || this.desabilitado) return
      if (this.$store.state.simulacao) {
        this.$emit('alterar', { ...cotacao, codigoSelecionado })
        return
      }

      const idSolicitacao = ++this.idSolicitacao
      if (this.controle) this.controle.abort()
      this.controle = new AbortController()
      this.selecionando = true
      this.codigoPendente = codigoSelecionado
      this.erro = ''
      try {
        await this.$store.dispatch('fretes/selecionar', {
          cotacaoId: cotacao.id, cep: cotacao.cep, enderecoId: cotacao.enderecoId || undefined,
          codigoFrete: codigoSelecionado, sinal: this.controle.signal,
        })
        if (idSolicitacao === this.idSolicitacao && this.cotacaoVisivel === cotacao) {
          this.$emit('alterar', { ...cotacao, codigoSelecionado })
        }
      } catch (erro) {
        if (idSolicitacao === this.idSolicitacao) {
          if ([409, 404, 503].includes(erro.estadoHttp)) this.$emit('alterar', null)
          this.erro = erro.message
        }
      } finally {
        if (idSolicitacao === this.idSolicitacao) {
          this.selecionando = false
          this.codigoPendente = null
        }
      }
    },
  },
}
</script>

<style scoped>
.opcao-frete:hover {
  background: var(--cor-clara);
}

input[type='radio'] {
  accent-color: var(--cor-preta);
}

button:disabled {
  opacity: 0.55;
  cursor: wait;
}
</style>
