<template>
  <fieldset class="painel-administrativo m-0 min-w-0 p-4 sm:p-6" :disabled="desabilitado">
    <legend class="sr-only">Variações</legend>
    <h2 class="titulo-secao-administrativa">Variações por cor e tamanho</h2>
    <p v-if="erro" class="erro-campo-administrativo mt-2" role="alert">{{ erro }}</p>
    <div v-for="(variacao, indice) in value" :key="variacao.id" class="mt-3 grid gap-2 sm:grid-cols-2">
      <label class="text-sm">Cor
        <input :value="variacao.cor" maxlength="60" class="campo-formulario block w-full"
          @input="alterar(indice, 'cor', $event.target.value)" />
      </label>
      <label class="text-sm">Tamanho
        <select :value="variacao.tamanho" class="campo-formulario block w-full"
          @change="alterar(indice, 'tamanho', $event.target.value)">
          <option value="">Selecione</option>
          <option v-for="tamanho in tamanhos" :key="tamanho" :value="tamanho">{{ tamanho }}</option>
        </select>
      </label>
      <label class="text-sm">Estoque da variação
        <input :value="variacao.estoque" type="number" min="0" max="999999" class="campo-formulario block w-full"
          @input="alterar(indice, 'estoque', $event.target.value === '' ? '' : Number($event.target.value))" />
      </label>
      <label class="text-sm">SKU da variação
        <input :value="variacao.sku" maxlength="64" class="campo-formulario block w-full"
          @input="alterar(indice, 'sku', $event.target.value)" />
      </label>
      <p v-if="variacao.reservado" class="mt-1 text-xs texto-suave">{{ variacao.reservado }} unidade(s) reservada(s)</p>
      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" :checked="variacao.ativo !== false"
          @change="alterar(indice, 'ativo', $event.target.checked)" /> Oferecer esta variação
      </label>
      <details class="col-span-full mb-2">
        <summary class="cursor-pointer text-sm">Logística da variação</summary>
        <CamposLogistica class="mt-2" :value="variacao.logistica || null"
          mensagem="Deixe os campos vazios para usar as medidas do produto."
          @input="alterar(indice, 'logistica', $event)" />
      </details>
      <button type="button" class="link-textual self-end"
        @click="$emit('input', value.filter((item) => item.id !== variacao.id))">
        Remover variação {{ indice + 1 }}
      </button>
    </div>
    <button type="button" class="botao botao--contorno botao--compacto mt-4" @click="adicionar">Adicionar
      variação</button>
  </fieldset>
</template>

<script>
import CamposLogistica from './CamposLogistica.vue'
import { TAMANHOS_PRODUTO } from '../utilitarios/produtos'

export default {
  name: 'VariacoesProdutoAdministrativo',
  components: { CamposLogistica },
  props: {
    value: { type: Array, required: true },
    erro: { type: String, default: '' },
    desabilitado: Boolean,
  },
  data() { return { tamanhos: TAMANHOS_PRODUTO } },
  methods: {
    adicionar() {
      const id = 'variacao-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
      this.$emit('input', [...this.value, { id, cor: '', tamanho: '', estoque: 0 }])
    },
    alterar(indice, campo, valor) {
      this.$emit('input', this.value.map((item, posicao) => posicao === indice ? { ...item, [campo]: valor } : item))
    },
  },
}
</script>
