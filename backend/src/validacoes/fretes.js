const ErroAplicacao = require("../utilitarios/erros");
const { identificador, objeto, invalidar, TAMANHOS } = require("./produtos");
const { validarCep, validarEnderecoId } = require("./enderecos");

function idValido(valor, campo) {
  const id = identificador(valor);
  if (!id) invalidar(campo, "Informe um identificador válido.");
  return id;
}

function validarCotacao(corpo) {
  const dados = objeto(corpo, "frete");
  const enderecoId =
    dados.enderecoId == null ? null : validarEnderecoId(dados.enderecoId);
  const cep = dados.cep == null && enderecoId ? null : validarCep(dados.cep);
  const produtoId =
    dados.produtoId == null ? null : idValido(dados.produtoId, "produtoId");
  const variacaoId =
    dados.variacaoId == null ? null : idValido(dados.variacaoId, "variacaoId");
  if (variacaoId && !produtoId)
    invalidar("produtoId", "Informe o produto da variação.");
  if (enderecoId && produtoId)
    invalidar("enderecoId", "Use o endereço salvo ao cotar o carrinho.");
  const tamanho = dados.tamanho == null ? null : dados.tamanho;
  if (tamanho && (!produtoId || !TAMANHOS.includes(tamanho)))
    invalidar("tamanho", "Selecione um tamanho válido.");
  return { cep, enderecoId, produtoId, variacaoId, tamanho };
}

function validarSelecao(corpo) {
  const dados = objeto(corpo, "frete");
  const cotacaoId = idValido(dados.cotacaoId, "cotacaoId");
  const enderecoId =
    dados.enderecoId == null ? null : validarEnderecoId(dados.enderecoId);
  const valorCep = dados.cep ?? dados.endereco?.cep;
  const cep = valorCep == null && enderecoId ? null : validarCep(valorCep);
  const codigoFrete = dados.codigoFrete;
  if (!["pac", "sedex"].includes(codigoFrete))
    invalidar("codigoFrete", "Selecione PAC ou SEDEX.");
  return { cotacaoId, enderecoId, cep, codigoFrete };
}

function validarRastreamento(valor) {
  const codigo = typeof valor === "string" && valor.trim().toUpperCase();
  if (codigo && /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(codigo)) {
    const pesos = [8, 6, 4, 2, 3, 5, 9, 7];
    const soma = pesos.reduce(
      (total, peso, i) => total + Number(codigo[i + 2]) * peso,
      0,
    );
    const digito = 11 - (soma % 11);
    if (Number(codigo[10]) === (digito === 10 ? 0 : digito === 11 ? 5 : digito))
      return codigo;
  }
  throw new ErroAplicacao(
    422,
    "rastreamento-invalido",
    "Informe um código de rastreamento válido dos Correios.",
    { rastreamento: "Confira os 13 caracteres do código dos Correios." },
  );
}

module.exports = {
  validarCotacao,
  validarSelecao,
  idValido,
  validarRastreamento,
};
