export function criarServicoPagamentos(http, fonteDados, autenticacao) {
  const recurso = (id) => "/pedidos/" + encodeURIComponent(id) + "/pagamento";
  return {
    iniciar: (id) => http.solicitar(recurso(id), { metodo: "POST" }),
    reconciliar: (id) =>
      http.solicitar(recurso(id) + "/reconciliacao", { metodo: "POST" }),
    solicitarEstorno: ({ id, pagamentoExterno }) =>
      http.solicitar("/administracao" + recurso(id) + "/solicitacao-estorno", {
        metodo: "POST",
        dados: { pagamentoExterno, confirmar: true },
      }),
    async listarFormas() {
      if (http) return http.solicitar("/pagamentos/formas");
      return [
        { id: "credito", rotulo: "Cartão de crédito", maximoParcelas: 6 },
        { id: "pix", rotulo: "PIX", maximoParcelas: 1 },
        { id: "boleto", rotulo: "Boleto bancário", maximoParcelas: 1 },
      ];
    },
    async consultar(pedidoId) {
      if (http) return http.solicitar(recurso(pedidoId));
      const sessao = await autenticacao.lerSessao();
      const { pedidos } = await fonteDados.carregar();
      const pedido =
        sessao &&
        pedidos.find(
          (item) =>
            String(item.id) === String(pedidoId) &&
            item.usuarioId === sessao.id,
        );
      if (!pedido) throw new Error("Pedido não encontrado.");
      return {
        situacao: pedido.situacaoPagamento,
        forma: pedido.formaPagamento,
      };
    },
  };
}
