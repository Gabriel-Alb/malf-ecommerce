const { objeto, invalidar, paginacao } = require("./produtos");

const { validarRastreamento } = require("./fretes");
const { SITUACOES: SITUACOES_EXPEDICAO } = require("../servicos/expedicao");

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
  const { situacao, rastreamento, postadoEm } = objeto(corpo, "pedido");
  if (!SITUACOES.includes(situacao))
    invalidar("situacao", "Selecione uma situação válida.");
  let data;
  if (postadoEm !== undefined) {
    data = new Date(typeof postadoEm === "string" ? postadoEm : NaN);
    if (situacao !== "enviado" || !Number.isFinite(data.getTime()) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(postadoEm) ||
        data.toISOString().slice(0, 19) !== postadoEm.slice(0, 19))
      invalidar("postadoEm", "Informe uma data de postagem válida.");
  }
  return {
    situacao,
    postadoEm: data,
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

function validarFiltrosExpedicao(consulta) {
  const { busca = "", situacao = "", modalidade = "", ocorrencias = "" } = consulta;
  if (typeof busca !== "string" || busca.length > 160)
    invalidar("busca", "Informe até 160 caracteres.");
  if (situacao !== "" && !SITUACOES_EXPEDICAO.includes(situacao))
    invalidar("situacao", "Selecione uma situação logística válida.");
  if (!["", "pac", "sedex"].includes(modalidade))
    invalidar("modalidade", "Selecione uma modalidade de frete válida.");
  if (!["", "sim"].includes(ocorrencias))
    invalidar("ocorrencias", "Selecione um filtro de ocorrências válido.");
  return { ...paginacao(consulta, 20), busca: busca.trim(), situacao, modalidade, ocorrencias };
}

module.exports = { validarAtualizacao, validarFiltros, validarFiltrosExpedicao };
