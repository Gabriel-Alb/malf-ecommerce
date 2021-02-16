<template>
  <div>
    <section class="destaque-colecao grid mx-auto superficie" aria-labelledby="titulo-inicio">
      <div class="texto-colecao self-center">
        <h1 id="titulo-inicio">Nova coleção em breve.</h1>
        <p>Enquanto isso, explore as peças que já estão disponíveis.</p>
        <router-link class="botao mt-6 sm:mt-7" to="/produtos">Ver produtos
          <IconeSeta />
        </router-link>
      </div>
      <img class="imagem-colecao" :src="imagemColecao" :srcset="imagensColecao"
        sizes="(max-width: 600px) 100vw, (max-width: 1600px) 50vw, 800px"
        alt="Modelo vestindo camiseta preta de corte amplo e calça grafite" width="1440" height="1440" />
    </section>
    <section class="recipiente pt-10 pb-14 sm:pt-12 sm:pb-16" aria-labelledby="titulo-destaques">
      <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 mb-5 sm:mb-7">
        <h2 id="titulo-destaques" class="titulo-secao">Escolhas essenciais</h2>
        <router-link class="link-textual" to="/produtos"><span>Ver todos os produtos</span>
          <IconeSeta />
        </router-link>
      </div>
      <p v-if="carregandoCatalogo" class="text-sm texto-suave" role="status">Carregando produtos…</p>
      <div v-else-if="erroCatalogo" class="text-sm">
        <p role="alert">{{ erroCatalogo }}</p>
        <button type="button" class="botao botao--contorno botao--compacto mt-3" @click="recarregarCatalogo">Tentar
          novamente</button>
      </div>
      <GradeProdutos v-else-if="produtosEmDestaque.length" :produtos="produtosEmDestaque" />
      <p v-else class="text-sm texto-suave">Nenhum produto em destaque.</p>
    </section>
  </div>
</template>

<script>
import GradeProdutos from '@/modulos/produtos/componentes/GradeProdutos.vue'
import IconeSeta from '@/compartilhado/componentes/IconeSeta.vue'
import imagemColecao from '@/recursos/imagens/colecao.jpg'
import imagemColecaoMenor from '@/recursos/imagens/colecao-640.jpg'

export default {
  name: 'TelaInicio',
  components: { GradeProdutos, IconeSeta },
  data() {
    return { imagemColecao, imagensColecao: imagemColecaoMenor + ' 640w, ' + imagemColecao + ' 1440w' }
  },
  computed: {
    carregandoCatalogo() { return this.$store.state.produtos.carregando },
    erroCatalogo() { return this.$store.state.produtos.erro },
    produtosAtivos() { return this.$store.getters['produtos/ativos'] },
    produtosEmDestaque() { return this.produtosAtivos.filter((produto) => produto.destaque) },
  },
  created() { if (!this.$store.state.simulacao) this.$store.dispatch('produtos/carregarVitrine') },
  methods: {
    recarregarCatalogo() { return this.$store.dispatch('produtos/carregar') },
  },
}
</script>

<style scoped>
.destaque-colecao {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  max-width: 1600px;
}

.texto-colecao {
  padding: 48px var(--margem-lateral-pagina);
  padding-left: max(var(--margem-lateral-pagina), calc((min(100vw, 1600px) - var(--largura-conteudo)) / 2 + var(--margem-lateral-pagina)));
}

h1 {
  font-size: clamp(36px, 4.5vw, 64px);
  line-height: 1.04;
  font-weight: 500;
  letter-spacing: -0.055em;
}

.destaque-colecao p {
  font-size: 16px;
  margin-top: 16px;
  color: var(--cor-escura);
}


.imagem-colecao {
  width: 100%;
  height: clamp(420px, 43vw, 550px);
  object-fit: cover;
  object-position: center 12%;
}


@media (max-width: 600px) {
  .destaque-colecao {
    grid-template-columns: 1fr;
  }

  .texto-colecao {
    padding-block: 36px 40px;
  }

  h1 {
    font-size: clamp(38px, 10vw, 56px);
  }

  .imagem-colecao {
    height: clamp(320px, 105vw, 420px);
  }
}
</style>
