export const CATEGORIAS_CATALOGO = [
  { id: "todos", rotulo: "Todos" },
  { id: "camisetas", rotulo: "Camisetas" },
  { id: "camisas", rotulo: "Camisas" },
  { id: "calcas", rotulo: "Calças" },
];

export const CATEGORIAS_PRODUTO = CATEGORIAS_CATALOGO.filter(
  ({ id }) => id !== "todos",
);
export const TAMANHOS_PRODUTO = ["P", "M", "G", "GG", "3G", "4G"];

export const LIMITE_ESTOQUE_BAIXO = 3;

export function buscarProduto(produtos, id) {
  return produtos.find((produto) => String(produto.id) === String(id));
}

export function somarEstoque(produto) {
  if (produto.variacoes && produto.variacoes.length)
    return produto.variacoes.reduce(
      (soma, variacao) =>
        soma + (variacao.ativo === false ? 0 : variacao.estoque),
      0,
    );
  return Object.values(produto.estoque).reduce(
    (soma, quantidade) => soma + quantidade,
    0,
  );
}

export function nivelEstoque(produto) {
  if (!somarEstoque(produto)) return "esgotado";
  const quantidades =
    produto.variacoes && produto.variacoes.length
      ? produto.variacoes
          .filter((item) => item.ativo !== false)
          .map((item) => item.estoque)
      : Object.values(produto.estoque);
  return quantidades.some((quantidade) => quantidade <= LIMITE_ESTOQUE_BAIXO)
    ? "baixo"
    : "em-estoque";
}

export function buscarVariacao(produto, variacaoId, tamanho) {
  return (produto.variacoes || []).find(
    (item) =>
      String(item.id) === String(variacaoId) && item.tamanho === tamanho,
  );
}

export function estoqueDisponivel(produto, tamanho, variacaoId) {
  if (!produto || !produto.ativo) return 0;
  if (produto.variacoes && produto.variacoes.length) {
    const variacao = buscarVariacao(produto, variacaoId, tamanho);
    return variacao && variacao.ativo !== false ? variacao.estoque : 0;
  }
  return variacaoId == null && TAMANHOS_PRODUTO.includes(tamanho)
    ? produto.estoque[tamanho] || 0
    : 0;
}
