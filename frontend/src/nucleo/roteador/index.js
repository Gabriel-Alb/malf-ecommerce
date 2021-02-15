import Vue from "vue";
import VueRouter from "vue-router";
import estadoGlobal from "@/nucleo/estado";
import rotasLoja from "./rotas/loja";
import rotaAdministrativa from "./rotas/administracao";
import {
  criarProtecaoAutenticacao,
  observarSessaoAdministrativa,
} from "./protecao";

Vue.use(VueRouter);

const ROTEADOR = new VueRouter({
  mode: "hash",
  routes: [...rotasLoja, rotaAdministrativa, { path: "*", redirect: "/" }],
  scrollBehavior(destino, origem, posicaoSalva) {
    return posicaoSalva || { x: 0, y: 0 };
  },
});

let caminhoEmCarregamento;
ROTEADOR.beforeEach(criarProtecaoAutenticacao(ROTEADOR, estadoGlobal));
ROTEADOR.beforeEach((destino, origem, prosseguir) => {
  caminhoEmCarregamento = destino.fullPath;
  prosseguir();
});
ROTEADOR.onError((erro) => {
  if (erro.name === "ChunkLoadError" || erro.code === "CSS_CHUNK_LOAD_FAILED") {
    estadoGlobal.commit("definirErroCarregamentoRota", {
      caminho: caminhoEmCarregamento,
      mensagem: "Não foi possível carregar a página. Verifique sua conexão.",
    });
    return;
  }
  console.error(erro);
});
ROTEADOR.afterEach((destino) => {
  estadoGlobal.commit("definirErroCarregamentoRota", null);
  const produto =
    destino.name === "produto" &&
    estadoGlobal.getters["produtos/porId"](destino.params.id);
  document.title =
    produto && produto.ativo
      ? produto.nome + " — MALF"
      : destino.meta.titulo || "MALF";
});
observarSessaoAdministrativa(ROTEADOR, estadoGlobal);

export default ROTEADOR;
