/* global process: readonly */
import Vue from "vue";
import Aplicacao from "./Aplicacao.vue";
import roteador from "./nucleo/roteador";
import estadoGlobal from "./nucleo/estado";
import "./recursos/estilos/tailwind.css";
import "./recursos/estilos/variaveis.css";
import "./recursos/estilos/global.css";

Vue.config.productionTip = false;
Vue.config.devtools = process.env.NODE_ENV === "development";

estadoGlobal.dispatch("inicializar");

new Vue({
  router: roteador,
  store: estadoGlobal,
  render: (criarElemento) => criarElemento(Aplicacao),
}).$mount("#aplicacao");
