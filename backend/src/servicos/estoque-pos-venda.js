const { bloquearEstoque, movimentarReservado, saldoLivre } = require("./estoque");
const ErroAplicacao = require("../utilitarios/erros");

const conflitoEstoque = () => new ErroAplicacao(
  409, "estoque-indisponivel", "A variação está indisponível para esta operação.",
);

function variacaoAtiva(variacao) {
  return variacao?.ativo && !variacao.retiradaEm;
}

function validarSubstituicao(variacao, item) {
  if (!variacaoAtiva(variacao) || String(variacao.produtoId) !== String(item.produtoId) ||
      saldoLivre(variacao) < item.quantidade)
    throw conflitoEstoque();
}

function criarEstoquePosVenda(banco) {
  const { VariacaoProduto } = banco.models;

  async function movimentarSubstituicoes(itens, operacao, transaction) {
    const referencias = await VariacaoProduto.findAll({
      where: { id: itens.map(({ variacaoSubstituicaoId }) => variacaoSubstituicaoId) },
      transaction,
    });
    const bloqueados = await bloquearEstoque(banco, referencias, transaction);
    const quantidades = new Map();
    const variacoes = new Map(bloqueados.variacoes.map((variacao) => [String(variacao.id), variacao]));
    const produtos = new Map(bloqueados.produtos.map((produto) => [String(produto.id), produto]));
    for (const item of itens) {
      const id = String(item.variacaoSubstituicaoId);
      const variacao = variacoes.get(id);
      if (!variacao) throw conflitoEstoque();
      const quantidade = (quantidades.get(id) || 0) + (operacao === "reservar" ? item.quantidade : -item.quantidade);
      if (operacao === "reservar") {
        const produto = produtos.get(String(variacao.produtoId));
        if (!produto || produto.excluidoEm) throw conflitoEstoque();
        validarSubstituicao(variacao, { produtoId: item.itemOriginal.produtoId, quantidade });
      }
      quantidades.set(id, quantidade);
    }
    await movimentarReservado(bloqueados, quantidades, transaction, operacao === "enviar");
  }

  async function conferir(itens, conferencia, transaction) {
    const revisao = new Map(conferencia?.map((linha) => [linha.itemId, linha.quantidadeRevenda]));
    if (revisao.size !== itens.length || itens.some((item) => !revisao.has(String(item.id)) || revisao.get(String(item.id)) > item.quantidade))
      throw new ErroAplicacao(422, "conferencia-invalida", "Classifique a quantidade para revenda de cada item recebido.");
    const recompor = itens.filter((item) => revisao.get(String(item.id)) > 0);
    const referencias = recompor.map(({ itemOriginal }) => ({ id: itemOriginal.variacaoId, produtoId: itemOriginal.produtoId }));
    if (referencias.some(({ id, produtoId }) => !id || !produtoId)) throw conflitoEstoque();
    const bloqueados = await bloquearEstoque(banco, referencias, transaction);
    const variacoes = new Map(bloqueados.variacoes.map((variacao) => [String(variacao.id), variacao]));
    const produtos = new Map(bloqueados.produtos.map((produto) => [String(produto.id), produto]));
    const quantidades = new Map();
    for (const item of recompor) {
      const id = String(item.itemOriginal.variacaoId);
      const variacao = variacoes.get(id);
      const produto = variacao && produtos.get(String(variacao.produtoId));
      if (!variacaoAtiva(variacao) || !produto || produto.excluidoEm) throw conflitoEstoque();
      quantidades.set(id, (quantidades.get(id) || 0) + revisao.get(String(item.id)));
    }
    const alterados = new Set();
    for (const [id, quantidade] of quantidades) {
      const variacao = variacoes.get(id);
      if (variacao.estoque + quantidade > 2147483647) throw conflitoEstoque();
      await variacao.increment("estoque", { by: quantidade, transaction });
      alterados.add(String(variacao.produtoId));
    }
    for (const id of alterados)
      await produtos.get(id).increment("estoqueVersao", { transaction });
    for (const item of itens)
      await item.update({ quantidadeRevenda: revisao.get(String(item.id)) }, { transaction });
  }

  return { movimentarSubstituicoes, conferir };
}

module.exports = { criarEstoquePosVenda, validarSubstituicao };
