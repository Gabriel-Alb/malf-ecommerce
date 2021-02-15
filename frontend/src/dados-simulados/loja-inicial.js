import { pedidosIniciais } from "./pedidos";
import { atualizarImagensCatalogo, produtosIniciais } from "./produtos";
import { criarNotificacao } from "@/modulos/notificacoes/utilitarios/notificacao";
import {
  buscarProduto,
  TAMANHOS_PRODUTO,
} from "@/modulos/produtos/utilitarios/produtos";
import { notificacaoEstoque } from "@/modulos/produtos/utilitarios/estoque";

const VERSAO_CATALOGO_SIMULADO = 2;
const IDS_PRODUTOS_SIMULADOS_REMOVIDOS = new Set([3, 4, 5, 6]);
const IDS_PEDIDOS_SIMULADOS_REMOVIDOS = new Set([1001, 1002]);

export function criarDadosIniciaisLoja(carrinhoLegado) {
  const produtos = produtosIniciais();
  const pedidos = pedidosIniciais(produtos);
  const pedidoMaisRecente = pedidos[0];

  return {
    versaoCatalogoSimulado: VERSAO_CATALOGO_SIMULADO,
    produtos,
    produtosRetirados: [],
    pedidos,
    notificacoes: [
      criarNotificacao(
        "pedido",
        pedidoMaisRecente.id,
        "Pedido aguardando envio",
        pedidoMaisRecente.numero + " · Separe para postagem.",
        pedidoMaisRecente.criadoEm,
      ),
      ...produtos.map((produto) => notificacaoEstoque(produto)).filter(Boolean),
    ].sort((primeiro, segundo) =>
      segundo.criadoEm.localeCompare(primeiro.criadoEm),
    ),
    carrinho: Array.isArray(carrinhoLegado)
      ? carrinhoLegado.filter(
          (item) =>
            item &&
            buscarProduto(produtos, item.produtoId) &&
            TAMANHOS_PRODUTO.includes(item.tamanho) &&
            Number.isSafeInteger(item.quantidade) &&
            item.quantidade > 0,
        )
      : [],
  };
}

export function atualizarCatalogoSimulado(dadosLoja) {
  if (dadosLoja.versaoCatalogoSimulado === VERSAO_CATALOGO_SIMULADO) {
    return {
      ...dadosLoja,
      produtos: dadosLoja.produtos.map(atualizarImagensCatalogo),
    };
  }

  const catalogo = produtosIniciais();
  const produtos = dadosLoja.produtos
    .filter((produto) => !IDS_PRODUTOS_SIMULADOS_REMOVIDOS.has(produto.id))
    .map((produto) => {
      const amostra = buscarProduto(catalogo, produto.id);
      if (!amostra) return produto;
      const {
        nome,
        descricao,
        caracteristicas,
        imagem,
        textoAlternativoImagem,
      } = amostra;
      return {
        ...produto,
        nome,
        descricao,
        caracteristicas,
        imagem,
        textoAlternativoImagem,
      };
    })
    .map(atualizarImagensCatalogo);
  const pedidos = dadosLoja.pedidos
    .filter((pedido) => !IDS_PEDIDOS_SIMULADOS_REMOVIDOS.has(pedido.id))
    .map((pedido) =>
      pedido.id === 1003
        ? {
            ...pedido,
            itens: pedido.itens.map((item) => ({
              ...item,
              nome: buscarProduto(catalogo, item.produtoId).nome,
            })),
          }
        : pedido,
    );
  const idsProdutosEmPedidos = new Set(
    pedidos.flatMap((pedido) => pedido.itens.map((item) => item.produtoId)),
  );
  const produtosRetirados = dadosLoja.produtosRetirados.filter(
    (produto) =>
      !IDS_PRODUTOS_SIMULADOS_REMOVIDOS.has(produto.id) ||
      idsProdutosEmPedidos.has(produto.id),
  );
  // Mantém o estoque dos pedidos feitos após a inicialização para permitir o cancelamento.
  for (const { id, estoque } of dadosLoja.produtos) {
    if (
      IDS_PRODUTOS_SIMULADOS_REMOVIDOS.has(id) &&
      idsProdutosEmPedidos.has(id)
    )
      produtosRetirados.push({ id, estoque });
  }

  return {
    ...dadosLoja,
    versaoCatalogoSimulado: VERSAO_CATALOGO_SIMULADO,
    produtos,
    produtosRetirados,
    pedidos,
    notificacoes: dadosLoja.notificacoes.filter(({ tipoDestino, destinoId }) =>
      tipoDestino === "produto"
        ? !IDS_PRODUTOS_SIMULADOS_REMOVIDOS.has(destinoId)
        : !IDS_PEDIDOS_SIMULADOS_REMOVIDOS.has(destinoId),
    ),
    carrinho: dadosLoja.carrinho.filter(
      (item) => !IDS_PRODUTOS_SIMULADOS_REMOVIDOS.has(Number(item.produtoId)),
    ),
  };
}
