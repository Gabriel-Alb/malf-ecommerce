const { objeto, invalidar, paginacao } = require("./produtos");

const { validarRastreamento } = require("./fretes");

const SITUACOES = [
  "aguardando-pagamento",
  "pago",
  "preparando",
  "aguardando-envio",
  "enviado",
  "entregue",
  "cancelado",
  "expirado",
  "excecao-financeira",
];
const PAGAMENTOS = [
  "pendente",
  "em-analise",
  "aprovado",
  "recusado",
  "cancelado",
  "expirado",
  "estornado",
  "estorno-parcial",
  "contestado",
];

function validarAtualizacao(corpo) {
  const { situacao, rastreamento } = objeto(corpo, "pedido");
  if (!SITUACOES.includes(situacao))
    invalidar("situacao", "Selecione uma situação válida.");
  return {
    situacao,
    rastreamento:
      rastreamento === undefined || rastreamento === ""
        ? rastreamento
        : validarRastreamento(rastreamento),
  };
}

function inicioDia(consulta, campo) {
  const valor = consulta[campo];
  if (!valor) return null;
  const utc = new Date(valor + "T00:00:00.000Z");
  if (
    typeof valor !== "string" ||
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(valor) ||
    !Number.isFinite(utc.getTime()) ||
    utc.toISOString().slice(0, 10) !== valor
  ) {
    invalidar(campo, "Informe uma data válida.");
  }
  return new Date(valor + "T00:00:00-03:00");
}

function validarFiltros(consulta, administrativo) {
  const pagina = paginacao(consulta, 20);
  if (!administrativo) return pagina;
  const {
    busca = "",
    situacao = "",
    pagamento = "",
    divergencia = "",
  } = consulta;
  if (divergencia !== "" && divergencia !== "sim")
    invalidar("divergencia", "Selecione um filtro financeiro válido.");
  if (typeof busca !== "string" || busca.length > 160)
    invalidar("busca", "Informe até 160 caracteres.");
  if (situacao && !SITUACOES.includes(situacao))
    invalidar("situacao", "Selecione uma situação válida.");
  if (pagamento && !PAGAMENTOS.includes(pagamento))
    invalidar("pagamento", "Selecione um estado de pagamento válido.");
  const inicio = inicioDia(consulta, "inicio");
  const fim = inicioDia(consulta, "fim");
  if (inicio && fim && inicio > fim)
    invalidar("fim", "Informe uma data final igual ou posterior à inicial.");
  if (fim) fim.setUTCDate(fim.getUTCDate() + 1);
  return {
    ...pagina,
    busca: busca.trim(),
    situacao,
    pagamento,
    inicio,
    fim,
    divergencia,
  };
}

module.exports = { validarAtualizacao, validarFiltros };
