const { createHash } = require("crypto");
const { invalidar, objeto, paginacao, quantidade, texto } = require("./produtos");
const { idValido, validarRastreamento } = require("./fretes");
const { ESTADOS, TIPOS, MOTIVOS } = require("../servicos/regras-pos-venda");

function hash(valor) {
  return createHash("sha256").update(valor).digest("hex");
}

function chaveOperacao(requisicao) {
  const chave = requisicao.get("Idempotency-Key");
  if (typeof chave !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(chave))
    invalidar("idempotencia", "Informe uma chave de operação válida.");
  return hash(chave);
}

function dataCivil(valor, campo) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor))
    invalidar(campo, "Informe uma data válida.");
  const data = new Date(valor + "T12:00:00.000Z");
  if (Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== valor || valor < "1900-01-01")
    invalidar(campo, "Informe uma data válida.");
  return valor;
}

function validarLista(valor, campo, normalizar) {
  if (!Array.isArray(valor) || !valor.length || valor.length > 100)
    invalidar(campo, "Informe de 1 a 100 itens.");
  const ids = new Set();
  const linhas = valor.map((dados) => {
    const linha = normalizar(objeto(dados, campo));
    const id = linha.itemPedidoId || linha.itemId;
    if (ids.has(id)) invalidar(campo, "Um item foi informado mais de uma vez.");
    ids.add(id);
    return linha;
  });
  return linhas.sort((a, b) => (a.itemPedidoId || a.itemId).localeCompare(b.itemPedidoId || b.itemId));
}

function validarSolicitacao(corpo) {
  const { tipo, motivo, observacoes, itens, descobertoEm } = objeto(corpo, "solicitacao");
  const definicao = MOTIVOS.find(({ id }) => id === motivo);
  if (!definicao?.tipos.includes(tipo))
    invalidar("motivo", "Selecione um motivo compatível com a solicitação.");
  const descoberta = motivo === "defeito-oculto" ? dataCivil(descobertoEm, "descobertoEm") : null;
  return {
    tipo,
    motivo,
    descobertoEm: descoberta,
    observacoes: texto(observacoes, "observacoes", 1500, true),
    itens: validarLista(itens, "itens", (linha) => {
      const unidades = quantidade(linha.quantidade, "quantidade");
      if (!unidades) invalidar("quantidade", "Informe pelo menos uma unidade.");
      if (tipo !== "troca" && linha.variacaoSubstituicaoId != null)
        invalidar("variacaoSubstituicaoId", "A devolução não reserva uma substituição.");
      return {
        itemPedidoId: idValido(linha.itemPedidoId, "itemPedidoId"),
        quantidade: unidades,
        variacaoSubstituicaoId: tipo === "troca"
          ? idValido(linha.variacaoSubstituicaoId, "variacaoSubstituicaoId")
          : null,
      };
    }),
  };
}

function rastreioOpcional(valor) {
  return valor == null || valor === "" ? null : validarRastreamento(valor);
}

function validarMovimentacao(corpo) {
  const dados = objeto(corpo, "movimentacao");
  const { situacao, justificativa, instrucoes, codigoPostagem, conferencia, reembolsoExternoId } = dados;
  if (!ESTADOS.includes(situacao)) invalidar("situacao", "Selecione uma situação válida.");
  if (reembolsoExternoId != null && reembolsoExternoId !== "" &&
      (typeof reembolsoExternoId !== "string" || !/^[1-9]\d{0,29}$/.test(reembolsoExternoId)))
    invalidar("reembolsoExternoId", "Informe o identificador numérico do reembolso.");
  const razao = texto(justificativa, "justificativa", 1500, true);
  const orientacoes = texto(instrucoes, "instrucoes", 2000, true);
  const postagem = texto(codigoPostagem, "codigoPostagem", 40, true);
  if (postagem && !/^[A-Za-z0-9 -]{3,40}$/.test(postagem))
    invalidar("codigoPostagem", "Confira o código de postagem.");
  const codigoRastreamento = rastreioOpcional(dados.codigoRastreamento);
  const codigoSubstituicao = rastreioOpcional(dados.codigoSubstituicao);
  if (["aprovada", "recusada", "cancelada"].includes(situacao) && !razao)
    invalidar("justificativa", "Informe a justificativa desta decisão.");
  if (situacao === "aguardando-postagem" && !orientacoes)
    invalidar("instrucoes", "Informe como o cliente deve devolver a mercadoria.");
  if (situacao === "substituicao-enviada" && !codigoSubstituicao)
    invalidar("codigoSubstituicao", "Informe o rastreamento da substituição.");
  if (situacao === "reembolsada" && !reembolsoExternoId)
    invalidar("reembolsoExternoId", "Informe o identificador do reembolso processado.");
  return {
    situacao,
    justificativa: razao,
    instrucoes: orientacoes,
    codigoPostagem: postagem,
    codigoRastreamento,
    codigoSubstituicao,
    reembolsoExternoId: reembolsoExternoId || null,
    conferencia: conferencia == null ? null : validarLista(conferencia, "conferencia", (linha) => ({
      itemId: idValido(linha.itemId, "itemId"),
      quantidadeRevenda: quantidade(linha.quantidadeRevenda, "quantidadeRevenda"),
    })),
  };
}

function validarFiltros(consulta) {
  const { busca = "", situacao = "", tipo = "", inicio = "", fim = "" } = consulta;
  if (typeof busca !== "string" || busca.length > 160 || busca.includes("\0"))
    invalidar("busca", "Informe até 160 caracteres.");
  if (situacao !== "" && !ESTADOS.includes(situacao))
    invalidar("situacao", "Selecione uma situação válida.");
  if (tipo !== "" && !TIPOS.includes(tipo)) invalidar("tipo", "Selecione um tipo válido.");
  const dataInicial = inicio !== "" ? new Date(dataCivil(inicio, "inicio") + "T00:00:00-03:00") : null;
  const dataFinal = fim !== "" ? new Date(dataCivil(fim, "fim") + "T00:00:00-03:00") : null;
  if (dataInicial && dataFinal && dataInicial > dataFinal)
    invalidar("fim", "Informe uma data final igual ou posterior à inicial.");
  if (dataFinal) dataFinal.setUTCDate(dataFinal.getUTCDate() + 1);
  return { ...paginacao(consulta, 20), busca: busca.trim(), situacao, tipo, inicio: dataInicial, fim: dataFinal };
}

module.exports = { chaveOperacao, hash, validarSolicitacao, validarMovimentacao, validarFiltros };
