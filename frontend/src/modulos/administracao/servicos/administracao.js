import { ErroApi } from "@/compartilhado/servicos/erro-api";
import { prepararProduto } from "@/modulos/produtos/servicos/catalogo";

export function criarServicoAdministracao(http) {
  const recurso = (caminho, id) =>
    "/administracao/" +
    caminho +
    (id == null ? "" : "/" + encodeURIComponent(id));
  return {
    carregar: () => http.solicitar(recurso("painel")),
    async listar({ colecao, sinal, ...parametros }) {
      const dados = await http.solicitar(recurso(colecao), {
        parametros,
        sinal,
      });
      if (
        !dados ||
        !Array.isArray(dados.itens) ||
        dados.itens.length > parametros.porPagina ||
        dados.pagina !== parametros.pagina ||
        dados.porPagina !== parametros.porPagina ||
        !Number.isSafeInteger(dados.total) ||
        dados.total < dados.itens.length
      ) {
        throw new ErroApi(
          0,
          "resposta-invalida",
          "A API retornou uma página administrativa inválida.",
        );
      }
      return colecao === "produtos"
        ? { ...dados, itens: dados.itens.map(prepararProduto) }
        : dados;
    },
    async consultar({ colecao, id, sinal }) {
      const dados = await http.solicitar(recurso(colecao, id), { sinal });
      return colecao === "produtos" ? prepararProduto(dados) : dados;
    },
    async salvarProduto({ produto, estoqueOriginal, variacoesOriginais }) {
      const { id, ...dados } = produto;
      const salvo = await http.solicitar(recurso("produtos", id), {
        metodo: id == null ? "POST" : "PUT",
        dados: { ...dados, estoqueOriginal, variacoesOriginais },
      });
      return { resultado: prepararProduto(salvo) };
    },
    salvarCupom: ({ id, ...dados }) =>
      http.solicitar(recurso("cupons", id), {
        metodo: id == null ? "POST" : "PUT",
        dados,
      }),
    removerProduto: (id) =>
      http.solicitar(recurso("produtos", id), { metodo: "DELETE" }),
    reconciliarPagamento: (id) =>
      http.solicitar(recurso('pedidos', id) + '/pagamento/reconciliacao', { metodo: 'POST' }),
    sincronizarRastreamento: (id) =>
      http.solicitar(recurso('pedidos', id) + '/rastreamento', { metodo: 'POST' }),
    async atualizarPedido({ id, ...dados }) {
      return {
        resultado: await http.solicitar(recurso("pedidos", id), {
          metodo: "PATCH",
          dados,
        }),
      };
    },
    marcarComoLida: (id) =>
      http.solicitar(recurso("notificacoes", id), {
        metodo: "PATCH",
        dados: { lida: true },
      }),
    marcarTodasComoLidas: () =>
      http.solicitar(recurso("notificacoes"), {
        metodo: "PATCH",
        dados: { lida: true },
      }),
  };
}
