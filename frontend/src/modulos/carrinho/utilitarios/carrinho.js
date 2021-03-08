import {
  estoqueDisponivel,
  buscarProduto,
  buscarVariacao,
} from "@/modulos/produtos/utilitarios/produtos";

export function montarItensCarrinho(linhas, produtos) {
  return linhas.flatMap(({ produtoId, tamanho, quantidade, variacaoId }) => {
    const produto = buscarProduto(produtos, produtoId);
    if (!produto) return [];
    const variacao = buscarVariacao(produto, variacaoId, tamanho);
    return [
      {
        produto,
        tamanho,
        quantidade,
        variacaoId,
        cor: variacao ? variacao.cor : produto.cor,
        preco:
          variacao && variacao.preco != null ? variacao.preco : produto.preco,
        disponivel: estoqueDisponivel(produto, tamanho, variacaoId),
      },
    ];
  });
}
