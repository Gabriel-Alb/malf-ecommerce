<template>
  <div>
    <p v-if="!completo" class="mb-2 text-sm texto-suave">{{ mensagem }}</p>
    <div class="grid grid-cols-2 gap-3">
      <label v-for="campo in campos" :key="campo.chave" class="min-w-0 text-sm">
        {{ campo.rotulo }}
        <input :value="value && value[campo.chave]" :step="campo.peso ? 1 : 0.1" :min="campo.peso ? 1 : 0.1"
          :max="campo.peso ? 30000 : 105" type="number" :inputmode="campo.peso ? 'numeric' : 'decimal'"
          :aria-invalid="Boolean(erro)" class="campo-formulario block w-full"
          @input="alterar(campo.chave, $event.target.value)" />
      </label>
    </div>
    <p v-if="erro" class="erro-campo-administrativo mt-2" role="alert">{{ erro }}</p>
  </div>
</template>

<script>
const CAMPOS = [
  { chave: 'pesoGr', rotulo: 'Peso (g)', peso: true },
  { chave: 'comprimentoCm', rotulo: 'Comprimento (cm)' },
  { chave: 'larguraCm', rotulo: 'Largura (cm)' },
  { chave: 'alturaCm', rotulo: 'Altura (cm)' },
]

export default {
  name: 'CamposLogistica',
  props: {
    value: { type: Object, default: null },
    mensagem: { type: String, required: true },
    erro: { type: String, default: '' },
  },
  data() { return { campos: CAMPOS } },
  computed: {
    completo() { return this.value && CAMPOS.every(({ chave }) => this.value[chave] > 0) },
  },
  methods: {
    alterar(chave, valor) {
      const dados = { ...this.value, [chave]: valor === '' ? null : Number(valor) }
      this.$emit('input', Object.values(dados).some((medida) => medida !== null) ? dados : null)
    },
  },
}
</script>
