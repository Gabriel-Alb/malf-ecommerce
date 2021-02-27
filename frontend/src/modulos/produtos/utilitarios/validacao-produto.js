import { CATEGORIAS_PRODUTO, TAMANHOS_PRODUTO } from "./produtos";

function logisticaValida(logistica) {
  if (logistica == null) return true;
  return ["pesoGr", "comprimentoCm", "larguraCm", "alturaCm"].every((campo) => {
    const valor = logistica[campo];
    const escala = campo === "pesoGr" ? 1 : 10;
    return (
      Number.isFinite(valor) &&
      valor > 0 &&
      valor <= (escala === 1 ? 30000 : 105) &&
      Math.round(valor * escala) / escala === valor
    );
  });
}

export function validarProduto(produto, categorias = CATEGORIAS_PRODUTO) {
  const erros = {};

  for (const campo of ["nome", "sku", "cor", "descricao", "categoria"]) {
    if (typeof produto[campo] !== "string" || !produto[campo].trim()) {
      erros[campo] = "Preencha este campo.";
    }
  }
  if (
    !erros.categoria &&
    !categorias.some(({ id }) => id === produto.categoria)
  ) {
    erros.categoria = "Selecione uma categoria válida.";
  }
  if (
    !Number.isFinite(produto.preco) ||
    produto.preco < 0 ||
    produto.preco > 21474836.47 ||
    Math.round(produto.preco * 100) / 100 !== produto.preco
  ) {
    erros.preco =
      "Informe um preço de R$ 0,00 a R$ 21.474.836,47, com até duas casas decimais.";
  }
  if (
    produto.precoOriginal != null &&
    (!Number.isFinite(produto.precoOriginal) ||
      produto.precoOriginal <= produto.preco ||
      produto.precoOriginal > 21474836.47 ||
      Math.round(produto.precoOriginal * 100) / 100 !== produto.precoOriginal)
  ) {
    erros.precoOriginal =
      "Informe um preço original maior que o preço atual, com até duas casas decimais.";
  }
  if (!logisticaValida(produto.logistica))
    erros.logistica =
      "Preencha o peso e as três dimensões válidas ou deixe os campos vazios.";
  const variacoes = produto.variacoes || [];
  const combinacoes = new Set();
  for (const variacao of variacoes) {
    const combinacao =
      variacao.cor.trim().toLocaleLowerCase("pt-BR") + ":" + variacao.tamanho;
    if (
      !variacao.cor.trim() ||
      !TAMANHOS_PRODUTO.includes(variacao.tamanho) ||
      !Number.isSafeInteger(variacao.estoque) ||
      variacao.estoque < 0 ||
      variacao.estoque > 999999 ||
      combinacoes.has(combinacao)
    ) {
      erros.variacoes =
        "Informe cor, tamanho e estoque para cada combinação. Use combinações únicas.";
    }
    if (!logisticaValida(variacao.logistica))
      erros.variacoes =
        "Preencha todas as medidas da variação ou deixe os campos vazios.";
    combinacoes.add(combinacao);
  }
  if (!produto.imagem) erros.imagens = "Selecione a imagem principal.";

  const estoque = Object.entries(produto.estoque || {});
  if (!estoque.length && !variacoes.length)
    erros.estoque = "Selecione pelo menos um tamanho.";
  for (const [tamanho, quantidade] of estoque) {
    if (!TAMANHOS_PRODUTO.includes(tamanho)) {
      erros.estoque = "Selecione tamanhos válidos.";
    } else if (
      !Number.isSafeInteger(quantidade) ||
      quantidade < 0 ||
      quantidade > 999999
    ) {
      erros["estoque-" + tamanho] = "Informe uma quantidade entre 0 e 999.999.";
    }
  }
  return erros;
}
