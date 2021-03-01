<template>
  <section class="painel-administrativo p-4 sm:p-6">
    <h2 class="titulo-secao-administrativa mb-3">Imagens</h2>
    <label for="produto-imagens" class="rotulo-administrativo">Selecionar imagens</label>
    <input id="produto-imagens" type="file" accept="image/png,image/jpeg,image/webp" multiple
      :disabled="processando || desabilitado" :aria-invalid="Boolean(erro)"
      :aria-describedby="erro ? 'produto-erro-imagens' : null" class="w-full text-sm" @change="selecionarImagens" />
    <p v-if="processando" class="mt-2 text-sm texto-suave" role="status">Preparando imagens…</p>
    <p v-if="erro" id="produto-erro-imagens" class="erro-campo-administrativo" role="alert">{{ erro }}</p>
    <div v-if="value.length" class="grid grid-cols-2 gap-3 mt-4">
      <div v-for="(foto, indice) in value" :key="indice" class="min-w-0">
        <img :src="foto" :alt="'Prévia da imagem ' + (indice + 1)" class="previa-imagem" />
        <div class="grid items-start gap-1 mt-2">
          <span v-if="indice === 0" class="indicador-administrativo justify-self-start">Imagem principal</span>
          <button v-else class="link-administrativo" type="button" :disabled="desabilitado"
            @click="definirImagemPrincipal(indice)">Definir como principal</button>
          <button v-if="indice > 1" class="link-administrativo" type="button" :disabled="desabilitado"
            :aria-label="'Mover imagem ' + (indice + 1) + ' para cima'" @click="moverParaCima(indice)">Mover para
            cima</button>
          <button class="link-administrativo remover-administrativo" type="button"
            :aria-label="'Remover imagem ' + (indice + 1)" :disabled="desabilitado"
            @click="remover(indice)">Remover</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script>
function prepararImagem(arquivo) {
  return new Promise((resolver, rejeitar) => {
    const url = URL.createObjectURL(arquivo)
    const imagem = new Image()
    imagem.onload = () => {
      try {
        const escala = Math.min(1, 1200 / Math.max(imagem.width, imagem.height))
        const telaDesenho = document.createElement('canvas')
        telaDesenho.width = Math.max(1, Math.round(imagem.width * escala))
        telaDesenho.height = Math.max(1, Math.round(imagem.height * escala))
        const contexto = telaDesenho.getContext('2d')
        contexto.fillStyle = '#f5f5f5'
        contexto.fillRect(0, 0, telaDesenho.width, telaDesenho.height)
        contexto.drawImage(imagem, 0, 0, telaDesenho.width, telaDesenho.height)
        resolver(telaDesenho.toDataURL('image/jpeg', 0.84))
      } catch {
        rejeitar(new Error('Não foi possível preparar a imagem.'))
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    imagem.onerror = () => {
      URL.revokeObjectURL(url)
      rejeitar(new Error('Não foi possível abrir a imagem selecionada.'))
    }
    imagem.src = url
  })
}

const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp']

export default {
  name: 'ImagensProdutoAdministrativo',
  props: {
    value: { type: Array, required: true },
    erro: { type: String, default: '' },
    desabilitado: { type: Boolean, default: false },
  },
  data() {
    return { processando: false }
  },
  beforeDestroy() { this.descartado = true },
  methods: {
    async selecionarImagens(evento) {
      const entradaArquivo = evento.target
      const arquivos = Array.from(entradaArquivo.files)
      entradaArquivo.value = ''
      if (!arquivos.length || this.desabilitado || this.processando) return

      if (this.value.length + arquivos.length > 6 || arquivos.some((arquivo) => arquivo.size > 10 * 1024 * 1024)) {
        this.$emit('erro', 'Selecione até seis fotos de até 10 MiB cada para preparação.')
        return
      }
      if (arquivos.some((arquivo) => !TIPOS_IMAGEM.includes(arquivo.type))) {
        this.$emit('erro', 'Selecione imagens JPG, PNG ou WebP.')
        return
      }

      this.$emit('erro', '')
      this.processando = true
      this.$emit('processando', true)
      try {
        const imagens = []
        for (const arquivo of arquivos) {
          imagens.push(await prepararImagem(arquivo))
          if (this.descartado) return
        }
        this.$emit('input', [...this.value, ...imagens])
      } catch (erro) {
        this.$emit('erro', erro.message)
      } finally {
        this.processando = false
        this.$emit('processando', false)
      }
    },
    definirImagemPrincipal(indice) {
      const restantes = this.value.filter((imagem, posicao) => posicao !== indice)
      this.$emit('input', [this.value[indice], ...restantes])
    },
    moverParaCima(indice) {
      const fotos = [...this.value]
      const [foto] = fotos.splice(indice, 1)
      fotos.splice(indice - 1, 0, foto)
      this.$emit('input', fotos)
    },
    remover(indice) {
      this.$emit('input', this.value.filter((imagem, posicao) => posicao !== indice))
    },
  },
}
</script>

<style scoped>
.previa-imagem {
  width: 100%;
  height: 120px;
  object-fit: cover;
  background: #f5f5f5;
}
</style>
