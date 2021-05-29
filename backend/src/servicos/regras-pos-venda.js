const ErroAplicacao = require("../utilitarios/erros");

const SOLICITADA = "solicitada";
const EM_ANALISE = "em-analise";
const APROVADA = "aprovada";
const RECUSADA = "recusada";
const AGUARDANDO_POSTAGEM = "aguardando-postagem";
const EM_TRANSITO = "em-transito";
const RECEBIDA = "recebida";
const EM_CONFERENCIA = "em-conferencia";
const AGUARDANDO_REEMBOLSO = "aguardando-reembolso";
const REEMBOLSADA = "reembolsada";
const AGUARDANDO_ENVIO = "aguardando-envio-substituicao";
const SUBSTITUICAO_ENVIADA = "substituicao-enviada";
const CONCLUIDA = "concluida";
const CANCELADA = "cancelada";

const FLUXO = {
  [SOLICITADA]: [EM_ANALISE, CANCELADA],
  [EM_ANALISE]: [APROVADA, RECUSADA, CANCELADA],
  [APROVADA]: [AGUARDANDO_POSTAGEM, CANCELADA],
  [AGUARDANDO_POSTAGEM]: [EM_TRANSITO, RECEBIDA, CANCELADA],
  [EM_TRANSITO]: [RECEBIDA],
  [RECEBIDA]: [EM_CONFERENCIA],
  [EM_CONFERENCIA]: [],
  [AGUARDANDO_REEMBOLSO]: [REEMBOLSADA],
  [REEMBOLSADA]: [],
  [AGUARDANDO_ENVIO]: [SUBSTITUICAO_ENVIADA],
  [SUBSTITUICAO_ENVIADA]: [CONCLUIDA],
  [RECUSADA]: [],
  [CONCLUIDA]: [],
  [CANCELADA]: [],
};

const ESTADOS = Object.keys(FLUXO);
const INATIVAS = [RECUSADA, CANCELADA];
const CANCELAVEIS_CLIENTE = [SOLICITADA, EM_ANALISE];
const TIPOS = ["troca", "devolucao"];
const MOTIVOS = [
  { id: "arrependimento", nome: "Direito de arrependimento", tipos: ["devolucao"] },
  { id: "defeito-aparente", nome: "Defeito aparente", tipos: TIPOS },
  { id: "defeito-oculto", nome: "Defeito descoberto após o recebimento", tipos: TIPOS },
  { id: "troca-comercial", nome: "Troca comercial", tipos: ["troca"] },
];

const dataLocal = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });
const UM_DIA = 86400000;

function diaCivil(data) {
  const [dia, mes, ano] = dataLocal.format(data).split("/").map(Number);
  return Date.UTC(ano, mes - 1, dia);
}

function diasDesde(inicio, agora) {
  return (diaCivil(agora) - diaCivil(inicio)) / UM_DIA;
}

function motivosDisponiveis(entrega, agora, diasComercial) {
  if (!entrega || entrega > agora) return [];
  const dias = diasDesde(entrega, agora);
  return MOTIVOS.filter(({ id }) => {
    if (id === "arrependimento") return dias <= 7;
    if (id === "defeito-aparente") return dias <= 90;
    if (id === "troca-comercial") return diasComercial > 0 && dias <= diasComercial;
    return true;
  });
}

function transicoes(solicitacao) {
  const { situacao, tipo, motivo, reembolsoCentavos, reembolsoExternoId, conferidaEm } = solicitacao;
  if (situacao === EM_CONFERENCIA) {
    if (tipo === "troca") return [AGUARDANDO_ENVIO];
    return [reembolsoExternoId || reembolsoCentavos === 0 ? CONCLUIDA : AGUARDANDO_REEMBOLSO];
  }
  if (situacao === REEMBOLSADA) return [conferidaEm ? CONCLUIDA : AGUARDANDO_POSTAGEM];
  const destinos = FLUXO[situacao].filter((estado) => estado !== CANCELADA || !reembolsoExternoId);
  if (situacao === APROVADA && motivo === "arrependimento" && reembolsoCentavos > 0)
    return [...destinos, AGUARDANDO_REEMBOLSO];
  return destinos;
}

function ratear(total, soma, subtotal) {
  return total ? Number(BigInt(total) * BigInt(subtotal) / BigInt(soma)) : 0;
}

function dadosDivergentes() {
  return new ErroAplicacao(409, "dados-pedido-divergentes", "Os valores históricos do pedido precisam ser conferidos.");
}

function calcularPrecos(pedido, itens) {
  const precos = new Map();
  const { subtotalCentavos, descontoCentavos, freteCentavos } = pedido;
  if (subtotalCentavos < 0 || descontoCentavos < 0 || descontoCentavos > subtotalCentavos ||
      freteCentavos < 0 ||
      (pedido.totalCentavos !== undefined && pedido.totalCentavos !== subtotalCentavos - descontoCentavos + freteCentavos))
    throw dadosDivergentes();
  let acumulado = 0;
  let descontoAnterior = 0;
  let freteAnterior = 0;
  for (const item of itens) {
    const bruto = item.quantidade * item.precoCentavos;
    acumulado += bruto;
    if (!Number.isSafeInteger(bruto) || bruto < 0 || acumulado > subtotalCentavos)
      throw dadosDivergentes();
    const desconto = ratear(descontoCentavos, subtotalCentavos, acumulado);
    const frete = subtotalCentavos
      ? ratear(freteCentavos, subtotalCentavos, acumulado)
      : (item === itens[itens.length - 1] ? freteCentavos : 0);
    precos.set(String(item.id), {
      quantidade: item.quantidade,
      liquido: bruto - (desconto - descontoAnterior),
      frete: frete - freteAnterior,
    });
    descontoAnterior = desconto;
    freteAnterior = frete;
  }
  if (acumulado !== subtotalCentavos) throw dadosDivergentes();
  return precos;
}

function alocarUnidades(preco, quantidade, consumidos) {
  const unidadesLiquido = Math.min(quantidade, preco.liquido % preco.quantidade - (consumidos.unidadesLiquido || 0));
  const unidadesFrete = Math.min(quantidade, preco.frete % preco.quantidade - (consumidos.unidadesFrete || 0));
  return {
    quantidade,
    unidadesLiquido,
    unidadesFrete,
    subtotalLiquidoCentavos: Math.floor(preco.liquido / preco.quantidade) * quantidade + unidadesLiquido,
    freteCentavos: Math.floor(preco.frete / preco.quantidade) * quantidade + unidadesFrete,
  };
}

module.exports = {
  ESTADOS, INATIVAS, CANCELAVEIS_CLIENTE, TIPOS, MOTIVOS, diasDesde,
  motivosDisponiveis, transicoes, calcularPrecos, alocarUnidades,
};
