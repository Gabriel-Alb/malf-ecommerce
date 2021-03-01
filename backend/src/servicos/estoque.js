const { randomBytes } = require("crypto");
const { isDeepStrictEqual } = require("util");
const ErroAplicacao = require("../utilitarios/erros");
const {
  chaveVariacao,
  invalidar,
  serializarLogistica,
} = require("../validacoes/produtos");

function saldoLivre(item) {
  return item.estoque - item.reservado;
}

function serializarEstoque(linhas, administrativo) {
  const ofertadas = linhas.filter(
    (item) => !item.retiradaEm && (administrativo || item.ativo),
  );
  return {
    estoque: Object.fromEntries(
      ofertadas
        .filter((item) => item.cor === null)
        .map((item) => [item.tamanho, saldoLivre(item)]),
    ),
    variacoes: ofertadas
      .filter((item) => item.cor !== null)
      .map((item) => ({
        id: String(item.id),
        cor: item.cor,
        tamanho: item.tamanho,
        estoque: saldoLivre(item),
        ...(item.precoCentavos === null
          ? {}
          : { preco: item.precoCentavos / 100 }),
        ...(administrativo
          ? {
              sku: item.sku,
              reservado: item.reservado,
              estoqueFisico: item.estoque,
              ativo: item.ativo,
              logistica: serializarLogistica(item),
            }
          : {}),
      })),
  };
}

function conflito(
  mensagem = "O estoque mudou durante a edição. Abra o produto novamente.",
) {
  throw new ErroAplicacao(409, "estoque-alterado", mensagem);
}

function conferirVersao(produto, anteriores, dados, alteracao) {
  const versao =
    dados.versao === undefined ? dados.estoqueVersao : dados.versao;
  if (versao !== undefined) {
    if (!Number.isSafeInteger(versao) || versao < 0)
      invalidar("estoque", "Informe uma versão de estoque válida.");
    if (versao !== produto.estoqueVersao) conflito();
    return;
  }
  const { estoque, variacoes } = serializarEstoque(anteriores, true);
  const comparar = (itens) =>
    itens
      .map(
        (item) =>
          item && {
            id: String(item.id),
            cor: item.cor,
            tamanho: item.tamanho,
            estoque: item.estoque,
            preco: item.preco ?? null,
          },
      )
      .sort((a, b) => String(a?.id).localeCompare(String(b?.id)));
  const simplesAtual =
    dados.estoqueOriginal !== undefined &&
    isDeepStrictEqual(estoque, dados.estoqueOriginal);
  const variacoesAtuais =
    Array.isArray(dados.variacoesOriginais) &&
    dados.variacoesOriginais.length <= 100 &&
    isDeepStrictEqual(comparar(variacoes), comparar(dados.variacoesOriginais));
  if (
    (dados.estoqueOriginal !== undefined && !simplesAtual) ||
    (dados.variacoesOriginais !== undefined && !variacoesAtuais) ||
    (alteracao && !(variacoes.length ? variacoesAtuais : simplesAtual))
  )
    conflito();
}

async function atualizarEstoque({
  banco,
  produto,
  grade,
  dados,
  transacao,
  novo = false,
}) {
  const { VariacaoProduto } = banco.models;
  // O chamador bloqueia o produto antes de bloquear as variações, em ordem de ID.
  const anteriores = novo
    ? []
    : await VariacaoProduto.findAll({
        where: { produtoId: produto.id },
        order: [["id", "ASC"]],
        transaction: transacao,
        lock: transacao.LOCK.UPDATE,
      });
  const porId = new Map(anteriores.map((item) => [String(item.id), item]));
  const porChave = new Map(
    anteriores.map((item) => [chaveVariacao(item), item]),
  );
  const mantidas = new Set();
  const gravacoes = [];
  for (const item of grade) {
    const informada = item.id ? porId.get(item.id) : null;
    if (item.id && (!informada || informada.retiradaEm))
      invalidar("variacoes", "A variação não pertence à grade deste produto.");
    const anterior = porChave.get(chaveVariacao(item));
    // Uma alteração de cor ou tamanho representa outra oferta e mantém a linha histórica.
    if (informada && anterior && informada !== anterior)
      invalidar("variacoes", "Já existe uma linha com esta cor e tamanho.");
    if (anterior) mantidas.add(anterior);
    let sku = item.sku || anterior?.sku;
    if (informada && !anterior && sku === informada.sku) sku = null;
    if (!sku && item.cor !== null)
      sku = "VAR-" + randomBytes(12).toString("hex").toUpperCase();
    const estoque = item.estoque + (anterior?.reservado || 0);
    const atributos = {
      cor: item.cor,
      tamanho: item.tamanho,
      sku: sku || null,
      estoque,
      precoCentavos: item.precoCentavos ?? null,
      ativo: item.ativo,
      retiradaEm: null,
    };
    for (const campo of ["pesoGr", "comprimentoMm", "larguraMm", "alturaMm"]) {
      if (item[campo] !== undefined) atributos[campo] = item[campo];
    }
    if (
      !anterior ||
      Object.keys(atributos).some(
        (campo) => atributos[campo] !== anterior[campo],
      )
    ) {
      gravacoes.push({ anterior, atributos });
    }
  }

  const retiradas = anteriores.filter(
    (item) => !item.retiradaEm && !mantidas.has(item),
  );
  if (!novo)
    conferirVersao(
      produto,
      anteriores,
      dados,
      gravacoes.length > 0 || retiradas.length > 0,
    );
  if (retiradas.some((item) => item.reservado > 0))
    conflito("Libere as reservas antes de remover a variação.");
  for (const item of retiradas)
    await item.update(
      { ativo: false, retiradaEm: new Date() },
      { transaction: transacao },
    );
  for (const { anterior, atributos } of gravacoes) {
    if (anterior) await anterior.update(atributos, { transaction: transacao });
    else
      await VariacaoProduto.create(
        { ...atributos, produtoId: produto.id },
        { transaction: transacao },
      );
  }
  if (!novo && (gravacoes.length || retiradas.length)) {
    await produto.increment("estoqueVersao", { transaction: transacao });
  }
  return Boolean(gravacoes.length || retiradas.length);
}

async function bloquearEstoque(banco, referencias, transaction) {
  const { Produto, VariacaoProduto } = banco.models;
  const lock = transaction.LOCK.UPDATE;
  const order = [["id", "ASC"]];
  const produtos = await Produto.findAll({
    where: { id: [...new Set(referencias.map(({ produtoId }) => produtoId))] },
    transaction,
    lock,
    order,
  });
  const variacoes = await VariacaoProduto.findAll({
    where: { id: referencias.map(({ id }) => id) },
    transaction,
    lock,
    order,
  });
  return { produtos, variacoes };
}

async function movimentarReservado(
  { produtos, variacoes },
  quantidades,
  transaction,
  confirmar = false,
) {
  const afetados = new Set();
  for (const variacao of variacoes) {
    const quantidade = quantidades.get(String(variacao.id));
    if (!quantidade) continue;
    const reservado = variacao.reservado + quantidade;
    const estoque = variacao.estoque + (confirmar ? quantidade : 0);
    if (reservado < 0 || reservado > estoque || (confirmar && quantidade > 0))
      conflito("O saldo reservado do produto mudou.");
    await variacao.update(
      { reservado, ...(confirmar ? { estoque } : {}) },
      { transaction },
    );
    afetados.add(String(variacao.produtoId));
  }
  for (const produto of produtos) {
    if (afetados.has(String(produto.id)))
      await produto.increment("estoqueVersao", { transaction });
  }
}

module.exports = {
  bloquearEstoque,
  movimentarReservado,
  saldoLivre,
  serializarEstoque,
  atualizarEstoque,
};
