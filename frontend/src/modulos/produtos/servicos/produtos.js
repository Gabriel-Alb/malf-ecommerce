import { buscarProduto, TAMANHOS_PRODUTO } from "../utilitarios/produtos";
import { validarProduto } from "../utilitarios/validacao-produto";
import { notificacaoEstoque } from "../utilitarios/estoque";

export function criarServicoProdutos(fonteDados, autenticacao, categorias) {
  return {
    async salvar({ produto, estoqueOriginal, variacoesOriginais }) {
      autenticacao.exigirAdministrador();
      const categoriasDisponiveis = categorias
        ? await categorias.listar()
        : undefined;
      return fonteDados.executarTransacao((dadosLoja) => {
        autenticacao.exigirAdministrador();
        const existente = buscarProduto(dadosLoja.produtos, produto.id);
        if (produto.id != null && !existente)
          throw new Error("Produto não encontrado.");
        if (
          existente &&
          estoqueOriginal &&
          TAMANHOS_PRODUTO.some(
            (tamanho) =>
              estoqueOriginal[tamanho] !== existente.estoque[tamanho],
          )
        ) {
          throw new Error(
            "O estoque mudou durante a edição. Abra o produto novamente para conferir as quantidades.",
          );
        }

        if (
          existente &&
          variacoesOriginais &&
          JSON.stringify(variacoesOriginais) !==
            JSON.stringify(existente.variacoes || [])
        ) {
          throw new Error(
            "As variações mudaram durante a edição. Abra o produto novamente.",
          );
        }
        const campos = validarProduto(produto, categoriasDisponiveis);
        const sku =
          typeof produto.sku === "string"
            ? produto.sku.trim().toUpperCase()
            : "";
        if (
          sku &&
          dadosLoja.produtos.some(
            (item) => item !== existente && item.sku.toUpperCase() === sku,
          )
        ) {
          campos.sku = "Já existe um produto com este SKU.";
        }
        const erro = Object.values(campos)[0];
        if (erro) throw Object.assign(new Error(erro), { campos });

        const id = existente
          ? existente.id
          : Math.max(
              0,
              ...dadosLoja.produtos.map((item) => item.id),
              ...dadosLoja.produtosRetirados.map((item) => item.id),
            ) + 1;
        const salvo = {
          ...produto,
          id,
          sku,
          estoque: { ...produto.estoque },
          caracteristicas: [...produto.caracteristicas],
          imagens: [...produto.imagens],
        };
        const produtos = existente
          ? dadosLoja.produtos.map((item) => (item.id === id ? salvo : item))
          : [...dadosLoja.produtos, salvo];
        const aviso = notificacaoEstoque(
          salvo,
          existente && existente.estoque,
          existente ? existente.variacoes : undefined,
        );

        return {
          resultado: salvo,
          alteracoes: {
            produtos,
            notificacoes: aviso
              ? [aviso, ...dadosLoja.notificacoes]
              : dadosLoja.notificacoes,
          },
        };
      });
    },
    remover(id) {
      return fonteDados.executarTransacao((dadosLoja) => {
        autenticacao.exigirAdministrador();
        const produto = buscarProduto(dadosLoja.produtos, id);
        if (!produto) throw new Error("Produto não encontrado.");
        return {
          alteracoes: {
            produtos: dadosLoja.produtos.filter(
              (item) => item.id !== produto.id,
            ),
            produtosRetirados: [
              ...dadosLoja.produtosRetirados,
              {
                id: produto.id,
                estoque: produto.estoque,
                variacoes: produto.variacoes,
              },
            ],
            carrinho: dadosLoja.carrinho.filter(
              (item) => String(item.produtoId) !== String(produto.id),
            ),
          },
        };
      });
    },
  };
}
