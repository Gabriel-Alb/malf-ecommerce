import { assinaturaComposicaoFrete } from "@/modulos/frete/utilitarios/frete";
import { montarItensCarrinho } from "../utilitarios/carrinho";
import {
  calcularTotalPedido,
  calcularSubtotalCentavos,
} from "@/compartilhado/utilitarios/valores-monetarios";

export function criarModuloCarrinho(servico) {
  let fila = Promise.resolve();
  let versao = 0;
  let leitura;

  function executar({ commit, getters, rootState }, operacao, dados) {
    const revisao = versao;
    const solicitacao = fila.then(async () => {
      if (revisao !== versao) return;
      commit("definirCarregamento", { carregando: true });
      try {
        const resposta = await servico[operacao](dados);
        if (revisao === versao) {
          if (operacao !== "carregar")
            commit(
              "definirAvisosSincronizacao",
              operacao === "sincronizar"
                ? resposta.dadosLoja.carrinhoApi.avisos
                : [],
            );
          const cotacao = rootState.fretes.cotacao;
          const composicao =
            cotacao && assinaturaComposicaoFrete(getters.itens);
          commit(
            "definirDadosLoja",
            operacao === "carregar"
              ? { carrinhoApi: resposta }
              : resposta.dadosLoja,
            { root: true },
          );
          if (
            cotacao &&
            composicao !== assinaturaComposicaoFrete(getters.itens)
          ) {
            commit("fretes/definirCotacao", null, { root: true });
          }
          commit("definirCarregamento", { carregando: false });
          return resposta;
        }
      } catch (erro) {
        if (revisao === versao)
          commit("definirCarregamento", {
            carregando: false,
            erro: erro.message,
          });
        throw erro;
      }
    });
    fila = solicitacao.catch(() => {});
    return solicitacao;
  }

  return {
    namespaced: true,
    state: () => ({
      linhas: [],
      dadosApi: null,
      cupom: null,
      carregando: Boolean(servico.carregar),
      erro: "",
      avisosSincronizacao: [],
    }),
    getters: {
      itens: ({ linhas, dadosApi }, getters, estadoRaiz) =>
        dadosApi
          ? dadosApi.itens
          : montarItensCarrinho(linhas, estadoRaiz.produtos.itens),
      quantidadeItens: ({ dadosApi }, getters) =>
        dadosApi && dadosApi.quantidadeItens !== undefined
          ? dadosApi.quantidadeItens
          : getters.itens.reduce((total, linha) => total + linha.quantidade, 0),
      avisos: ({ dadosApi, avisosSincronizacao }) => [
        ...new Set([
          ...avisosSincronizacao,
          ...((dadosApi && dadosApi.avisos) || []),
        ]),
      ],
      subtotalCentavos: ({ dadosApi }, getters) =>
        dadosApi
          ? dadosApi.subtotalCentavos === undefined
            ? Math.round(dadosApi.subtotal * 100)
            : dadosApi.subtotalCentavos
          : calcularSubtotalCentavos(
              getters.itens.map(({ produto, preco, quantidade }) => ({
                preco: preco == null ? produto.preco : preco,
                quantidade,
              })),
            ),
      subtotal: (estado, getters) => getters.subtotalCentavos / 100,
      cupom: ({ dadosApi, cupom }) => (dadosApi ? dadosApi.cupom : cupom),
      desconto: ({ dadosApi }, getters) =>
        dadosApi
          ? dadosApi.descontoCentavos === undefined
            ? dadosApi.desconto
            : dadosApi.descontoCentavos / 100
          : getters.cupom
          ? Math.round(getters.subtotalCentavos / 10) / 100
          : 0,
      modalidadeFrete: (estado, getters, raiz) => {
        const { cotacao } = raiz.fretes;
        return (
          (cotacao &&
            cotacao.opcoes.find(
              (opcao) => opcao.codigo === cotacao.codigoSelecionado,
            )) ||
          null
        );
      },
      total: ({ dadosApi }, getters) =>
        calcularTotalPedido(
          dadosApi && dadosApi.totalCentavos !== undefined
            ? dadosApi.totalCentavos
            : getters.subtotalCentavos - Math.round(getters.desconto * 100),
          getters.modalidadeFrete ? getters.modalidadeFrete.preco : 0,
        ),
    },
    mutations: {
      definirAvisosSincronizacao(estado, avisos = []) {
        estado.avisosSincronizacao = avisos;
      },
      definirCupom(estado, cupom) {
        estado.cupom = cupom;
      },
      definirCarregamento(estado, { carregando, erro = "" }) {
        Object.assign(estado, { carregando, erro });
      },
      limpar(estado) {
        Object.assign(estado, {
          linhas: [],
          dadosApi: null,
          cupom: null,
          carregando: false,
          erro: "",
          avisosSincronizacao: [],
        });
      },
    },
    actions: {
      carregar(contexto) {
        if (!servico.carregar) return;
        if (leitura) return leitura;
        const solicitacao = executar(contexto, "carregar").finally(() => {
          if (leitura === solicitacao) leitura = null;
        });
        leitura = solicitacao;
        return solicitacao;
      },
      sincronizar(contexto) {
        return servico.sincronizar && executar(contexto, "sincronizar");
      },
      limpar({ commit }) {
        versao += 1;
        leitura = null;
        commit("limpar");
        commit("fretes/definirCotacao", null, { root: true });
      },
      async esvaziar(contexto) {
        await executar(contexto, "esvaziar");
        if (!servico.carregar) contexto.commit("definirCupom", null);
      },
      adicionarItem: (contexto, dados) =>
        executar(contexto, "adicionarItem", dados),
      definirQuantidade: (contexto, dados) =>
        executar(contexto, "definirQuantidade", dados),
      removerItem: (contexto, dados) =>
        executar(contexto, "removerItem", dados),
      aplicarCupom(contexto, codigo) {
        if (servico.aplicarCupom)
          return executar(contexto, "aplicarCupom", codigo);
        if (codigo.trim().toUpperCase() !== "MALF10")
          throw new Error("Cupom inválido. Na demonstração, use MALF10.");
        contexto.commit("definirCupom", "MALF10");
      },
      removerCupom(contexto) {
        if (servico.removerCupom) return executar(contexto, "removerCupom");
        contexto.commit("definirCupom", null);
      },
      resumir(contexto, { sinal, ...dados }) {
        return servico.resumir(dados, sinal);
      },
    },
  };
}
