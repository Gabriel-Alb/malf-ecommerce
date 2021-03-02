const ErroAplicacao = require("../utilitarios/erros");
const {
  TAMANHOS,
  identificador,
  invalidar,
  objeto,
  quantidade,
} = require("./produtos");

function validarQuantidade(valor) {
  if (valor === 0)
    invalidar("quantidade", "Informe uma quantidade de pelo menos 1.");
  return quantidade(valor, "quantidade");
}

function validarAdicao(corpo) {
  const dados = objeto(corpo, "item");
  const produtoId = identificador(dados.produtoId);
  if (!produtoId) invalidar("produtoId", "Informe um produto válido.");
  if (!TAMANHOS.includes(dados.tamanho))
    invalidar("tamanho", "Selecione um tamanho válido.");
  const variacaoId = identificador(dados.variacaoId);
  if (dados.variacaoId != null && !variacaoId)
    invalidar("variacaoId", "Selecione uma variação válida.");
  return {
    produtoId,
    tamanho: dados.tamanho,
    variacaoId,
    quantidade: validarQuantidade(
      dados.quantidade === undefined ? 1 : dados.quantidade,
    ),
  };
}

function validarLinha(valor) {
  const id = identificador(valor);
  if (!id)
    throw new ErroAplicacao(
      404,
      "recurso-inexistente",
      "Item do carrinho não encontrado.",
    );
  return id;
}

module.exports = { validarAdicao, validarQuantidade, validarLinha };
