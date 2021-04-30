const { centavos } = require("./mercado-pago");

const ESTADOS = {
  pending: "pendente",
  in_process: "em-analise",
  authorized: "em-analise",
  in_mediation: "contestado",
  approved: "aprovado",
  rejected: "recusado",
  cancelled: "cancelado",
  expired: "expirado",
  refunded: "estornado",
  charged_back: "contestado",
};
const ESTADOS_COM_RECEBIMENTO = [
  "aprovado",
  "estornado",
  "estorno-parcial",
  "contestado",
];

const PRECEDENCIA = {
  pendente: 0,
  "em-analise": 1,
  recusado: 2,
  cancelado: 2,
  expirado: 2,
  aprovado: 3,
  "estorno-parcial": 4,
  contestado: 5,
  estornado: 6,
};

function estadoFinanceiro(remota, motivo) {
  const valor = centavos(remota.transaction_amount);
  const reembolsado = centavos(
    remota.transaction_amount_refunded ??
      (remota.status === "refunded" ? remota.transaction_amount : 0),
  );
  let situacao = typeof remota.status === "string" &&
    Object.prototype.hasOwnProperty.call(ESTADOS, remota.status)
    ? ESTADOS[remota.status]
    : null;
  if (remota.status === "cancelled" && motivo === "expired")
    situacao = "expirado";
  if (situacao === "aprovado" && reembolsado > 0)
    situacao = reembolsado === valor ? "estornado" : "estorno-parcial";
  return { valor, reembolsado, situacao };
}

function composicaoFinanceira(remota) {
  const taxas = remota.fee_details;
  let taxasCentavos = null;
  if (Array.isArray(taxas) && taxas.length > 0) {
    const valores = taxas.map((taxa) => ({
      pagador: taxa?.fee_payer,
      valor: centavos(taxa?.amount),
    }));
    if (valores.every(({ pagador, valor }) =>
      ["collector", "payer"].includes(pagador) && valor !== null
    )) {
      const total = valores.reduce(
        (soma, { pagador, valor }) => soma + (pagador === "collector" ? valor : 0),
        0,
      );
      if (Number.isSafeInteger(total)) taxasCentavos = total;
    }
  }
  return {
    brutoCentavos: centavos(remota.transaction_amount),
    descontoCentavos: centavos(remota.coupon_amount),
    freteCentavos: centavos(remota.shipping_amount),
    taxasCentavos,
    liquidoCentavos: centavos(remota.transaction_details?.net_received_amount),
  };
}

function foraDeOrdem(anterior, atual) {
  if (!anterior) return false;
  const situacao = anterior.situacao;
  const dataAnterior = Date.parse(anterior.atualizado);
  return (
    (ESTADOS_COM_RECEBIMENTO.includes(situacao) &&
      !ESTADOS_COM_RECEBIMENTO.includes(atual.situacao)) ||
    (situacao === "estornado" && atual.situacao !== "estornado") ||
    anterior.reembolsado > atual.reembolsado ||
    (dataAnterior === atual.atualizado.getTime() &&
      PRECEDENCIA[situacao] > PRECEDENCIA[atual.situacao])
  );
}

module.exports = { estadoFinanceiro, composicaoFinanceira, foraDeOrdem, ESTADOS_COM_RECEBIMENTO };
