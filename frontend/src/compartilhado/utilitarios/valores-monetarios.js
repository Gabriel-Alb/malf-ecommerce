export function converterParaCentavos(preco) {
  return Math.round(preco * 100);
}

export function calcularSubtotalCentavos(itens) {
  return itens.reduce(
    (total, { preco, quantidade }) =>
      total + converterParaCentavos(preco) * quantidade,
    0,
  );
}

export function calcularTotalPedido(subtotal, precoFrete = 0) {
  return (subtotal + converterParaCentavos(precoFrete)) / 100;
}
