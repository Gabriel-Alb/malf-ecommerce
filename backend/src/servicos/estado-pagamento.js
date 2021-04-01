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
  let situacao = Object.prototype.hasOwnProperty.call(ESTADOS, remota.status)
    ? ESTADOS[remota.status]
    : null;
  if (remota.status === "cancelled" && motivo === "expired")
    situacao = "expirado";
  if (situacao === "aprovado" && reembolsado > 0)
    situacao = reembolsado === valor ? "estornado" : "estorno-parcial";
  return { valor, reembolsado, situacao };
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

module.exports = { estadoFinanceiro, foraDeOrdem, ESTADOS_COM_RECEBIMENTO };
