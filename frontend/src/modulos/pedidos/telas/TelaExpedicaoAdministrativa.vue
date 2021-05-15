<template>
  <section>
    <header class="cabecalho-pagina-administrativa">
      <h1 class="titulo-pagina">Expedição</h1>
    </header>

    <div v-if="resumo" class="grid grid-cols-2 gap-2 mb-5 sm:grid-cols-3 xl:grid-cols-5" aria-label="Resumo da expedição">
      <button v-for="(rotulo, estado) in situacoes" :key="estado" type="button"
        class="painel-administrativo resumo-expedicao p-3 text-left text-sm" :aria-pressed="situacao === estado"
        @click="situacao = situacao === estado ? '' : estado">
        <span class="block font-medium text-lg">{{ resumo[estado] || 0 }}</span>
        {{ rotulo }}
      </button>
    </div>

    <section class="painel-administrativo" aria-label="Fila de expedição">
      <div class="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-4">
        <label>
          <span class="rotulo-administrativo">Buscar pedido</span>
          <input v-model.trim="busca" type="search" maxlength="160" class="campo-formulario w-full"
            placeholder="Número, cliente ou rastreio" />
        </label>
        <label>
          <span class="rotulo-administrativo">Situação logística</span>
          <select v-model="situacao" class="campo-formulario w-full">
            <option value="">Todas as situações</option>
            <option v-for="(rotulo, estado) in situacoes" :key="estado" :value="estado">{{ rotulo }}</option>
          </select>
        </label>
        <label>
          <span class="rotulo-administrativo">Modalidade</span>
          <select v-model="modalidade" class="campo-formulario w-full">
            <option value="">Todas as modalidades</option>
            <option value="pac">PAC</option>
            <option value="sedex">SEDEX</option>
          </select>
        </label>
        <label>
          <span class="rotulo-administrativo">Ocorrências</span>
          <select v-model="ocorrencias" class="campo-formulario w-full">
            <option value="">Todos os pedidos</option>
            <option value="sim">Com ocorrências registradas</option>
          </select>
        </label>
      </div>
      <ul v-if="itensDaPagina.length" class="list-none m-0 p-0">
        <li v-for="pedido in itensDaPagina" :key="pedido.id"
          class="grid gap-2 border-0 border-t border-solid borda-suave p-4 text-sm md:grid-cols-2 xl:grid-cols-3">
          <div class="min-w-0 break-words">
            <router-link :to="{ name: 'detalhes-expedicao', params: { id: pedido.id } }" class="link-administrativo">
              {{ pedido.numero }}
            </router-link>
            <p class="texto-suave mt-1">{{ pedido.cliente }} · {{ formatarDataAdministrativa(pedido.criadoEm) }}</p>
          </div>
          <div>
            <IndicadorSituacao :situacao="pedido.situacao" expedicao />
            <p v-if="pedido.temOcorrencias" class="mt-1 texto-suave">Com ocorrências registradas</p>
          </div>
          <p class="break-words">{{ pedido.modalidade.toUpperCase() }}<template v-if="pedido.codigoRastreamento">
            · {{ pedido.codigoRastreamento }}</template></p>
        </li>
      </ul>
      <p v-else-if="!carregandoColecao && !erroColecao" class="estado-vazio-administrativo">Nenhum pedido encontrado.</p>
      <PaginacaoAdministrativa :pagina="pagina" :ultima-pagina="ultimaPagina" :carregando="carregandoColecao"
        :erro="erroColecao" @navegar="irParaPagina" @recarregar="carregarColecao()" />
    </section>
  </section>
</template>

<script>
import PaginacaoAdministrativa from '@/modulos/administracao/componentes/PaginacaoAdministrativa.vue'
import { criarColecaoAdministrativa } from '@/modulos/administracao/utilitarios/colecao-administrativa'
import { formatarDataAdministrativa } from '@/compartilhado/utilitarios/formatacao'
import IndicadorSituacao from '../componentes/IndicadorSituacao.vue'
import { SITUACOES_EXPEDICAO } from '../utilitarios/expedicao'

export default {
  name: 'TelaExpedicaoAdministrativa',
  mixins: [criarColecaoAdministrativa('expedicao')],
  components: { PaginacaoAdministrativa, IndicadorSituacao },
  data: () => ({ busca: '', situacao: '', modalidade: '', ocorrencias: '', situacoes: SITUACOES_EXPEDICAO, resumo: null }),
  computed: {
    filtrosColecao() {
      const { busca, situacao, modalidade, ocorrencias } = this
      return { busca, situacao, modalidade, ocorrencias }
    },
    itensDemonstracao() { return [] },
  },
  watch: {
    respostaColecao(resposta) {
      if (resposta) this.resumo = resposta.resumo
    },
  },
  methods: { formatarDataAdministrativa },
}
</script>

<style scoped>
.resumo-expedicao[aria-pressed='true'] {
  box-shadow: inset 0 0 0 1px currentColor;
}
</style>
