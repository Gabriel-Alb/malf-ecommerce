import { normalizarCarrinho } from "@/modulos/carrinho/servicos/carrinho-api";

export function criarServicoPedidosApi(http, administracao) {
  const recurso = (id) => "/pedidos/" + encodeURIComponent(id);
  return {
    async registrarPedido({ chave, resumoId }) {
      const { pedido, carrinho } = await http.solicitar("/pedidos", {
        metodo: "POST",
        dados: { resumoId },
        cabecalhos: { "Idempotency-Key": chave },
      });
      return {
        resultado: pedido,
        dadosLoja: { carrinhoApi: normalizarCarrinho(carrinho) },
      };
    },
    atualizar: administracao.atualizarPedido,
    listarMeus: (pagina) =>
      http.solicitar("/pedidos", { parametros: { pagina, porPagina: 20 } }),
    consultarMeu: (id) => http.solicitar(recurso(id)),
    cancelarMeu: (id) =>
      http.solicitar(recurso(id) + "/cancelamento", { metodo: "POST" }),
  };
}
