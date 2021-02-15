import {
  calcularTotalPedido,
  calcularSubtotalCentavos,
} from "@/compartilhado/utilitarios/valores-monetarios";

export function pedidosIniciais(catalogo) {
  const registros = [
    [
      1003,
      "2026-11-24T18:22:00Z",
      "Marina Alves",
      "aguardando-envio",
      1,
      "M",
      2,
      "",
    ],
  ];
  return registros.map(
    ([
      id,
      criadoEm,
      nome,
      situacao,
      produtoId,
      tamanho,
      quantidade,
      rastreamento,
    ]) => {
      const produto = catalogo.find((item) => item.id === produtoId);
      const estoqueBaixado = situacao !== "aguardando-pagamento";
      const frete = { codigo: "pac", nome: "PAC", preco: 15.9, dias: 5 };
      const itens = [
        {
          produtoId,
          nome: produto.nome,
          sku: produto.sku,
          preco: produto.preco,
          quantidade,
          tamanho,
        },
      ];
      return {
        id,
        numero: "MALF-" + id,
        criadoEm,
        cliente: {
          nome,
          email: nome.toLowerCase().replace(" ", ".") + "@example.com",
          telefone: "(11) 90000-0000",
        },
        endereco: {
          cep: "01001-000",
          rua: "Rua de Exemplo",
          numero: "100",
          complemento: "",
          bairro: "Centro",
          cidade: "São Paulo",
          estado: "SP",
        },
        itens,
        frete,
        formaPagamento: "Cartão de crédito",
        parcelas: 1,
        total: calcularTotalPedido(
          calcularSubtotalCentavos(itens),
          frete.preco,
        ),
        situacaoPagamento: estoqueBaixado ? "aprovado" : "pendente",
        situacao,
        rastreamento,
        estoqueBaixado,
      };
    },
  );
}
