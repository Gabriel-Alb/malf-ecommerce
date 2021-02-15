import { criarNotificacao } from "@/modulos/notificacoes/utilitarios/notificacao";
import {
  buscarProduto,
  buscarVariacao,
  LIMITE_ESTOQUE_BAIXO,
  nivelEstoque,
  somarEstoque,
} from "./produtos";

export function notificacaoEstoque(
  produto,
  estoqueAnterior,
  variacoesAnteriores = [],
) {
  const nivel = nivelEstoque(produto);
  if (
    nivel === "esgotado" &&
    (!estoqueAnterior ||
      somarEstoque({
        estoque: estoqueAnterior,
        variacoes: variacoesAnteriores,
      }) > 0)
  ) {
    return criarNotificacao(
      "produto",
      produto.id,
      "Produto esgotado",
      produto.nome + " está sem estoque.",
    );
  }
  const variacoes = produto.variacoes || [];
  const entradas = variacoes.length
    ? variacoes.map((variacao) => ({
        rotulo: variacao.cor + " / " + variacao.tamanho,
        quantidade: variacao.estoque,
        anterior: (
          variacoesAnteriores.find((item) => item.id === variacao.id) || {}
        ).estoque,
      }))
    : Object.entries(produto.estoque).map(([tamanho, quantidade]) => ({
        rotulo: tamanho,
        quantidade,
        anterior: estoqueAnterior ? estoqueAnterior[tamanho] : undefined,
      }));
  const estoqueBaixo = entradas.filter(
    ({ quantidade, anterior }) =>
      quantidade <= LIMITE_ESTOQUE_BAIXO &&
      (anterior === undefined || anterior > LIMITE_ESTOQUE_BAIXO),
  );
  if (nivel === "baixo" && estoqueBaixo.length) {
    return criarNotificacao(
      "produto",
      produto.id,
      "Estoque baixo",
      produto.nome +
        " · " +
        estoqueBaixo.map(({ rotulo }) => rotulo).join(", "),
    );
  }
  return null;
}

export function alterarEstoque(dadosLoja, itens, direcao) {
  const alteracoesEstoque = new Map();
  const alteracoesVariacoes = new Map();
  for (const item of itens) {
    const produto =
      buscarProduto(dadosLoja.produtos, item.produtoId) ||
      buscarProduto(dadosLoja.produtosRetirados, item.produtoId);
    if (!produto || (direcao < 0 && !produto.ativo)) {
      throw new Error(item.nome + " não está disponível para venda.");
    }
    if (item.variacaoId != null) {
      const variacoes =
        alteracoesVariacoes.get(produto.id) || produto.variacoes || [];
      const variacao = buscarVariacao(
        { variacoes },
        item.variacaoId,
        item.tamanho,
      );
      if (!variacao && direcao > 0) continue;
      if (!variacao || variacao.estoque + item.quantidade * direcao < 0)
        throw new Error(
          "Estoque insuficiente para a variação de " + item.nome + ".",
        );
      alteracoesVariacoes.set(
        produto.id,
        variacoes.map((entrada) =>
          entrada === variacao
            ? {
                ...entrada,
                estoque: entrada.estoque + item.quantidade * direcao,
              }
            : entrada,
        ),
      );
      continue;
    }
    if (direcao < 0 && produto.variacoes && produto.variacoes.length)
      throw new Error("Selecione uma variação disponível.");
    const estoque = alteracoesEstoque.get(produto.id) || { ...produto.estoque };
    const quantidade = (estoque[item.tamanho] || 0) + item.quantidade * direcao;
    if (quantidade < 0)
      throw new Error(
        "Estoque insuficiente para " +
          item.nome +
          " no tamanho " +
          item.tamanho +
          ".",
      );
    estoque[item.tamanho] = quantidade;
    alteracoesEstoque.set(produto.id, estoque);
  }

  const notificacoes = [];
  const produtos = dadosLoja.produtos.map((produto) => {
    if (
      !alteracoesEstoque.has(produto.id) &&
      !alteracoesVariacoes.has(produto.id)
    )
      return produto;
    const atualizado = {
      ...produto,
      estoque: alteracoesEstoque.get(produto.id) || produto.estoque,
      variacoes: alteracoesVariacoes.get(produto.id) || produto.variacoes,
    };
    if (direcao < 0) {
      const aviso = notificacaoEstoque(
        atualizado,
        produto.estoque,
        produto.variacoes,
      );
      if (aviso) notificacoes.push(aviso);
    }
    return atualizado;
  });
  const produtosRetirados = dadosLoja.produtosRetirados.map((produto) =>
    alteracoesEstoque.has(produto.id) || alteracoesVariacoes.has(produto.id)
      ? {
          ...produto,
          estoque: alteracoesEstoque.get(produto.id) || produto.estoque,
          variacoes: alteracoesVariacoes.get(produto.id) || produto.variacoes,
        }
      : produto,
  );
  return { produtos, produtosRetirados, notificacoes };
}
