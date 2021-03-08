<template>
  <section>
    <h1 class="titulo-pagina">Cupons</h1>
    <p v-if="simulacao" class="mt-5 text-sm texto-suave">O gerenciamento de cupons está disponível no modo API.</p>
    <template v-else>
      <form class="painel-administrativo mt-5 p-4 sm:p-6" @submit.prevent="salvar">
        <h2 class="text-lg font-medium">{{ editando ? 'Editar cupom' : 'Cadastrar cupom' }}</h2>
        <fieldset :disabled="enviando" class="m-0 mt-4 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2 lg:grid-cols-3">
          <label class="text-sm">Código
            <input v-model.trim="formulario.codigo" required maxlength="48" pattern="[A-Za-z0-9\-]+" autocomplete="off"
              class="campo-formulario block w-full" />
          </label>
          <label class="text-sm">Tipo de desconto
            <select v-model="formulario.tipo" class="campo-formulario block w-full">
              <option value="percentual">Percentual</option>
              <option value="fixo">Valor fixo</option>
            </select>
          </label>
          <label class="text-sm">{{ formulario.tipo === 'percentual' ? 'Desconto (%)' : 'Desconto (R$)' }}
            <input v-model="formulario.desconto" type="number" required min="0.01" step="0.01"
              :max="formulario.tipo === 'percentual' ? 100 : 21474836.47" class="campo-formulario block w-full" />
          </label>
          <label class="text-sm">Compra mínima (R$)
            <input v-model="formulario.minimo" type="number" min="0" max="21474836.47" step="0.01"
              class="campo-formulario block w-full" />
          </label>
          <label class="text-sm">Início
            <input v-model="formulario.iniciaEm" type="datetime-local" step="1" class="campo-formulario block w-full" />
          </label>
          <label class="text-sm">Validade
            <input v-model="formulario.expiraEm" type="datetime-local" step="1" class="campo-formulario block w-full" />
          </label>
          <label class="text-sm">Limite total de usos
            <input v-model="formulario.maximoUsos" type="number" min="1" max="2147483647" step="1"
              class="campo-formulario block w-full" />
          </label>
          <label class="text-sm">Limite de usos por cliente
            <input v-model="formulario.maximoUsosPorCliente" type="number" min="1" max="2147483647" step="1"
              class="campo-formulario block w-full" />
          </label>
          <label class="text-sm">Status
            <select v-model="formulario.ativo" class="campo-formulario block w-full">
              <option :value="true">Ativo</option>
              <option :value="false">Inativo</option>
            </select>
          </label>
        </fieldset>
        <div class="mt-4 flex flex-wrap gap-3">
          <button type="submit" class="botao botao--compacto" :disabled="enviando">{{ editando ? 'Salvar alterações' :
            'Cadastrar cupom' }}</button>
          <button v-if="editando" type="button" class="botao botao--contorno botao--compacto" :disabled="enviando"
            @click="limpar">Cancelar</button>
        </div>
        <p v-if="mensagem" class="mt-3 text-sm" role="status">{{ mensagem }}</p>
        <p v-if="erro" class="mt-3 erro-campo-administrativo text-sm" role="alert">{{ erro }}</p>
      </form>
      <div class="painel-administrativo mt-5 p-4 sm:p-6">
        <h2 class="text-lg font-medium">Cupons cadastrados</h2>
        <p v-if="!itensDaPagina.length && !carregandoColecao && !erroColecao" class="mt-3 text-sm">Nenhum cupom
          cadastrado.</p>
        <ul v-if="itensDaPagina.length" class="mt-3 list-none p-0">
          <li v-for="cupom in itensDaPagina" :key="cupom.id"
            class="flex flex-wrap items-center gap-3 border-0 border-b border-solid borda-suave py-3 text-sm">
            <div class="mr-auto">
              <p class="font-medium">{{ cupom.codigo }} <span class="font-normal texto-suave">· {{ cupom.ativo ? 'Ativo'
                  : 'Inativo' }}</span></p>
              <p class="texto-suave">{{ rotuloDesconto(cupom) }} · {{ cupom.usos }} {{ cupom.usos === 1 ? 'uso confirmado' : 'usos confirmados' }}</p>
            </div>
            <button type="button" class="border-0 bg-transparent p-0 underline texto-suave" :disabled="enviando"
              :aria-label="'Editar ' + cupom.codigo" @click="editar(cupom.id)">Editar</button>
          </li>
        </ul>
        <PaginacaoAdministrativa :pagina="pagina" :ultima-pagina="ultimaPagina" :carregando="carregandoColecao"
          :erro="erroColecao" @navegar="irParaPagina" @recarregar="carregarColecao()" />
      </div>
    </template>
  </section>
</template>

<script>
import PaginacaoAdministrativa from '@/modulos/administracao/componentes/PaginacaoAdministrativa.vue'
import { criarColecaoAdministrativa } from '@/modulos/administracao/utilitarios/colecao-administrativa'
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'

function formularioInicial() {
  return {
    codigo: '', tipo: 'percentual', desconto: '', minimo: '', iniciaEm: '', expiraEm: '',
    maximoUsos: '', maximoUsosPorCliente: '', ativo: true
  }
}

function horarioLocal(valor) {
  if (!valor) return ''
  const data = new Date(valor)
  return new Date(data.getTime() - data.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
}

export default {
  name: 'TelaCuponsAdministrativos',
  components: { PaginacaoAdministrativa },
  mixins: [criarColecaoAdministrativa('cupons')],
  data() { return { formulario: formularioInicial(), editando: null, enviando: false, mensagem: '', erro: '' } },
  computed: { itensDemonstracao() { return [] } },
  methods: {
    rotuloDesconto(cupom) {
      return cupom.percentualPontosBase == null ? formatarPreco(cupom.descontoCentavos / 100)
        : (cupom.percentualPontosBase / 100).toLocaleString('pt-BR') + '%'
    },
    limpar() {
      this.editando = null
      this.formulario = formularioInicial()
      this.erro = ''
    },
    async editar(id) {
      if (this.enviando) return
      this.enviando = true
      this.mensagem = ''
      this.erro = ''
      try {
        const cupom = await this.$store.dispatch('administracao/consultar', { colecao: 'cupons', id })
        const tipo = cupom.percentualPontosBase == null ? 'fixo' : 'percentual'
        this.formulario = {
          codigo: cupom.codigo, tipo,
          desconto: (tipo === 'fixo' ? cupom.descontoCentavos : cupom.percentualPontosBase) / 100,
          minimo: cupom.minimoCentavos / 100,
          iniciaEm: horarioLocal(cupom.iniciaEm), expiraEm: horarioLocal(cupom.expiraEm),
          maximoUsos: cupom.maximoUsos || '', maximoUsosPorCliente: cupom.maximoUsosPorCliente || '', ativo: cupom.ativo,
        }
        this.editando = cupom.id
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.enviando = false
      }
    },
    async salvar() {
      if (this.enviando) return
      this.enviando = true
      this.mensagem = ''
      this.erro = ''
      try {
        const { codigo, tipo, desconto, minimo, iniciaEm, expiraEm, maximoUsos, maximoUsosPorCliente, ativo } = this.formulario
        const converterData = (valor) => valor ? new Date(valor).toISOString() : null
        const descontoInteiro = Math.round(Number(desconto) * 100)
        await this.$store.dispatch('administracao/salvarCupom', {
          id: this.editando, codigo, ativo, minimoCentavos: Math.round(Number(minimo) * 100),
          percentualPontosBase: tipo === 'percentual' ? descontoInteiro : null,
          descontoCentavos: tipo === 'fixo' ? descontoInteiro : null,
          iniciaEm: converterData(iniciaEm), expiraEm: converterData(expiraEm),
          maximoUsos: maximoUsos === '' ? null : Number(maximoUsos),
          maximoUsosPorCliente: maximoUsosPorCliente === '' ? null : Number(maximoUsosPorCliente),
        })
        this.limpar()
        this.mensagem = 'Cupom salvo.'
        await this.carregarColecao()
      } catch (erro) {
        this.erro = Object.values(erro.campos || {})[0] || erro.message
      } finally {
        this.enviando = false
      }
    },
  },
}
</script>
