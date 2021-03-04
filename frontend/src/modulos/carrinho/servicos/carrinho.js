import {
  estoqueDisponivel,
  buscarProduto,
} from "@/modulos/produtos/utilitarios/produtos";

function correspondeAoItem(item, produtoId, tamanho, variacaoId) {
  return (
    String(item.produtoId) === String(produtoId) &&
    item.tamanho === tamanho &&
    (item.variacaoId || null) === (variacaoId || null)
  );
}

function comQuantidade(
  { carrinho, produtos },
  produtoId,
  tamanho,
  quantidade,
  variacaoId,
) {
  const produto = buscarProduto(produtos, produtoId);
  const disponivel = estoqueDisponivel(produto, tamanho, variacaoId);
  if (!disponivel) throw new Error("Este tamanho está indisponível.");
  if (
    !Number.isSafeInteger(quantidade) ||
    quantidade < 1 ||
    quantidade > disponivel
  ) {
    throw new Error(
      "Estoque disponível para este tamanho: " + disponivel + ".",
    );
  }
  const existente = carrinho.some((item) =>
    correspondeAoItem(item, produtoId, tamanho, variacaoId),
  );
  return existente
    ? carrinho.map((item) =>
        correspondeAoItem(item, produtoId, tamanho, variacaoId)
          ? { ...item, quantidade }
          : item,
      )
    : [
        ...carrinho,
        {
          produtoId: produto.id,
          tamanho,
          quantidade,
          ...(variacaoId != null ? { variacaoId } : {}),
        },
      ];
}

export function criarServicoCarrinho(fonteDados) {
  return {
    adicionarItem({ produtoId, tamanho, variacaoId }) {
      return fonteDados.executarTransacao((dadosLoja) => {
        const item = dadosLoja.carrinho.find((linha) =>
          correspondeAoItem(linha, produtoId, tamanho, variacaoId),
        );
        const carrinho = comQuantidade(
          dadosLoja,
          produtoId,
          tamanho,
          (item ? item.quantidade : 0) + 1,
          variacaoId,
        );
        return { alteracoes: { carrinho } };
      });
    },
    definirQuantidade({ produtoId, tamanho, quantidade, variacaoId }) {
      return fonteDados.executarTransacao((dadosLoja) => ({
        alteracoes: {
          carrinho: comQuantidade(
            dadosLoja,
            produtoId,
            tamanho,
            quantidade,
            variacaoId,
          ),
        },
      }));
    },
    esvaziar() {
      return fonteDados.executarTransacao(() => ({
        alteracoes: { carrinho: [] },
      }));
    },
    removerItem({ produtoId, tamanho, variacaoId }) {
      return fonteDados.executarTransacao((dadosLoja) => ({
        alteracoes: {
          carrinho: dadosLoja.carrinho.filter(
            (item) => !correspondeAoItem(item, produtoId, tamanho, variacaoId),
          ),
        },
      }));
    },
  };
}
