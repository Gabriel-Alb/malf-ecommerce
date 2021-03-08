const {
  LIMITE_INTEIRO,
  invalidar,
  objeto,
  texto,
  booleano,
} = require("./produtos");

function validarCodigo(valor) {
  const codigo = texto(valor, "codigo", 48).toUpperCase();
  if (!/^[A-Z0-9-]{1,48}$/.test(codigo))
    invalidar("codigo", "Use até 48 letras, números ou hífens.");
  return codigo;
}

function inteiro(valor, campo, minimo = 1, maximo = LIMITE_INTEIRO) {
  if (valor == null) return null;
  if (!Number.isSafeInteger(valor) || valor < minimo || valor > maximo) {
    invalidar(
      campo,
      "Informe um número inteiro entre " + minimo + " e " + maximo + ".",
    );
  }
  return valor;
}

function data(valor, campo) {
  if (valor == null) return null;
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      valor,
    ) ||
    !Number.isFinite(Date.parse(valor)) ||
    valor.startsWith("0000")
  )
    invalidar(campo, "Informe uma data e hora com fuso horário.");
  const dia = new Date(valor.slice(0, 10)).toISOString().slice(0, 10);
  if (dia !== valor.slice(0, 10)) invalidar(campo, "Informe uma data válida.");
  return new Date(valor);
}

function validarCupom(corpo) {
  const dados = objeto(corpo, "cupom");
  const percentualPontosBase = inteiro(
    dados.percentualPontosBase,
    "percentualPontosBase",
    1,
    10000,
  );
  const descontoCentavos = inteiro(dados.descontoCentavos, "descontoCentavos");
  if ((percentualPontosBase === null) === (descontoCentavos === null)) {
    invalidar("desconto", "Informe um desconto percentual ou de valor fixo.");
  }
  const iniciaEm = data(dados.iniciaEm, "iniciaEm");
  const expiraEm = data(dados.expiraEm, "expiraEm");
  if (iniciaEm && expiraEm && expiraEm <= iniciaEm)
    invalidar("expiraEm", "Informe uma validade posterior ao início.");
  return {
    codigo: validarCodigo(dados.codigo),
    percentualPontosBase,
    descontoCentavos,
    minimoCentavos: inteiro(dados.minimoCentavos, "minimoCentavos", 0) ?? 0,
    maximoUsos: inteiro(dados.maximoUsos, "maximoUsos"),
    maximoUsosPorCliente: inteiro(
      dados.maximoUsosPorCliente,
      "maximoUsosPorCliente",
    ),
    iniciaEm,
    expiraEm,
    ativo: booleano(dados.ativo, "ativo", true),
  };
}

module.exports = { validarCodigo, validarCupom };
