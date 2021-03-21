export const SITUACOES_PEDIDO = [
  { id: "aguardando-pagamento", rotulo: "Aguardando pagamento" },
  { id: "pago", rotulo: "Pagamento aprovado" },
  { id: "preparando", rotulo: "Preparando pedido" },
  { id: "aguardando-envio", rotulo: "Aguardando envio" },
  { id: "enviado", rotulo: "Enviado" },
  { id: "entregue", rotulo: "Entregue" },
  { id: "cancelado", rotulo: "Cancelado" },
  { id: "expirado", rotulo: "Expirado" },
  { id: "excecao-financeira", rotulo: "Em análise financeira" },
];

export const SITUACOES_PAGAMENTO = [
  { id: "pendente", rotulo: "Aguardando pagamento" },
  { id: "aprovado", rotulo: "Aprovado" },
  { id: "recusado", rotulo: "Recusado" },
  { id: "em-analise", rotulo: "Em análise" },
  { id: "cancelado", rotulo: "Cancelado" },
  { id: "expirado", rotulo: "Expirado" },
  { id: "estornado", rotulo: "Estornado" },
  { id: "estorno-parcial", rotulo: "Estorno parcial" },
  { id: "contestado", rotulo: "Contestado" },
];

export function buscarPedido(pedidos, id) {
  return pedidos.find((pedido) => String(pedido.id) === String(id));
}
