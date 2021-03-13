const ErroAplicacao = require("../utilitarios/erros");

function indisponivel(codigo = "correios-indisponiveis") {
  return new ErroAplicacao(
    503,
    codigo,
    "O serviço dos Correios está indisponível no momento.",
  );
}

function centavos(valor) {
  if (
    typeof valor !== "string" ||
    !/^(?:\d{1,8}|\d{1,3}(?:\.\d{3}){1,2}),\d{2}$/.test(valor)
  )
    throw indisponivel("correios-resposta-invalida");
  const inteiro = Number(valor.replace(/[.,]/g, ""));
  if (inteiro > 2147483647) throw indisponivel("correios-resposta-invalida");
  return inteiro;
}

function semCobertura() {
  return new ErroAplicacao(
    422,
    "frete-indisponivel",
    "Nenhuma modalidade com entrega domiciliar está disponível para este CEP.",
  );
}

function semRastreamento() {
  return new ErroAplicacao(
    404,
    "rastreamento-inexistente",
    "Rastreamento não encontrado.",
  );
}

module.exports = { indisponivel, centavos, semCobertura, semRastreamento };
