const dominios = [
  require("./contas"),
  require("./catalogo"),
  require("./checkout"),
  require("./pedidos"),
  require("./pos-venda"),
];

function definirModelos(banco) {
  function definir(nome, tabela, atributos, opcoes) {
    return banco.define(nome, atributos, {
      tableName: tabela,
      underscored: true,
      createdAt: "criadoEm",
      updatedAt: "atualizadoEm",
      ...opcoes,
    });
  }
  for (const dominio of dominios) dominio(definir);

  const modelos = banco.models;
  function vincular(
    origem,
    destino,
    chave,
    singular,
    plural,
    onDelete,
    onUpdate = "NO ACTION",
  ) {
    const opcoes = { foreignKey: chave, onDelete, onUpdate };
    modelos[origem].belongsTo(modelos[destino], { ...opcoes, as: singular });
    if (plural)
      modelos[destino].hasMany(modelos[origem], { ...opcoes, as: plural });
  }

  vincular(
    "IdentidadeSocial",
    "Usuario",
    "usuarioId",
    "usuario",
    "identidadesSociais",
    "CASCADE",
  );
  vincular(
    "TokenUsuario",
    "Usuario",
    "usuarioId",
    "usuario",
    "tokens",
    "CASCADE",
  );
  vincular(
    "Endereco",
    "Usuario",
    "usuarioId",
    "usuario",
    "enderecos",
    "CASCADE",
  );
  vincular(
    "Produto",
    "Categoria",
    "categoriaId",
    "categoria",
    "produtos",
    "RESTRICT",
    "CASCADE",
  );
  vincular(
    "ImagemProduto",
    "Produto",
    "produtoId",
    "produto",
    "imagens",
    "CASCADE",
  );
  vincular(
    "VariacaoProduto",
    "Produto",
    "produtoId",
    "produto",
    "variacoes",
    "CASCADE",
  );
  vincular(
    "Carrinho",
    "Usuario",
    "usuarioId",
    "usuario",
    "carrinhos",
    "CASCADE",
  );
  vincular("Carrinho", "Cupom", "cupomId", "cupom", "carrinhos", "SET NULL");
  vincular(
    "ItemCarrinho",
    "Carrinho",
    "carrinhoId",
    "carrinho",
    "itens",
    "CASCADE",
  );
  vincular(
    "ItemCarrinho",
    "VariacaoProduto",
    "variacaoId",
    "variacao",
    null,
    "RESTRICT",
  );
  vincular(
    "CotacaoFrete",
    "Carrinho",
    "carrinhoId",
    "carrinho",
    "cotacoes",
    "CASCADE",
  );
  vincular("CotacaoFrete", "Produto", "produtoId", "produto", null, "CASCADE");
  vincular(
    "RevisaoCheckout",
    "Carrinho",
    "carrinhoId",
    "carrinho",
    "revisoes",
    "CASCADE",
  );
  vincular(
    "RevisaoCheckout",
    "CotacaoFrete",
    "cotacaoId",
    "cotacao",
    null,
    "CASCADE",
  );
  vincular("Pedido", "Usuario", "usuarioId", "usuario", "pedidos", "SET NULL");
  vincular("Pedido", "Cupom", "cupomId", "cupom", null, "SET NULL");
  vincular("ItemPedido", "Pedido", "pedidoId", "pedido", "itens", "RESTRICT");
  vincular("ItemPedido", "Produto", "produtoId", "produto", null, "SET NULL");
  vincular(
    "ItemPedido",
    "VariacaoProduto",
    "variacaoId",
    "variacao",
    null,
    "SET NULL",
  );
  vincular(
    "ReservaEstoque",
    "VariacaoProduto",
    "variacaoId",
    "variacao",
    "reservas",
    "RESTRICT",
  );
  vincular(
    "EventoPagamento",
    "Pagamento",
    "pagamentoId",
    "pagamento",
    "eventos",
    "RESTRICT",
  );
  vincular(
    "Notificacao",
    "Produto",
    "produtoId",
    "produto",
    "notificacoes",
    "RESTRICT",
  );
  vincular(
    "Notificacao",
    "Pedido",
    "pedidoId",
    "pedido",
    "notificacoes",
    "RESTRICT",
  );
  vincular(
    "RegistroAuditoria",
    "Usuario",
    "usuarioId",
    "ator",
    "auditoria",
    "SET NULL",
  );

  function vincularUnico(origem, destino, chave, relacao, inversa) {
    vincular(origem, destino, chave, relacao, null, "RESTRICT");
    modelos[destino].hasOne(modelos[origem], {
      as: inversa,
      foreignKey: chave,
      onDelete: "RESTRICT",
      onUpdate: "NO ACTION",
    });
  }
  vincularUnico(
    "ReservaEstoque",
    "ItemPedido",
    "itemPedidoId",
    "item",
    "reserva",
  );
  vincularUnico("Pagamento", "Pedido", "pedidoId", "pedido", "pagamento");
  vincularUnico("Envio", "Pedido", "pedidoId", "pedido", "envio");
  vincular("MovimentacaoEnvio", "Usuario", "usuarioId", "operador", null, "SET NULL");
  vincularUnico(
    "IdempotenciaPedido",
    "Pedido",
    "pedidoId",
    "pedido",
    "idempotencia",
  );
  vincular("SolicitacaoPosVenda", "Pedido", "pedidoId", "pedido", "solicitacoesPosVenda", "RESTRICT");
  vincular("ItemSolicitacaoPosVenda", "SolicitacaoPosVenda", "solicitacaoId", "solicitacao", "itens", "RESTRICT");
  vincular("ItemSolicitacaoPosVenda", "ItemPedido", "itemPedidoId", "itemOriginal", null, "RESTRICT");
  vincular("ItemSolicitacaoPosVenda", "VariacaoProduto", "variacaoSubstituicaoId", "variacaoSubstituicao", null, "RESTRICT");
  vincular("HistoricoPosVenda", "SolicitacaoPosVenda", "solicitacaoId", "solicitacao", "historico", "RESTRICT");
  vincular("HistoricoPosVenda", "Usuario", "usuarioId", "operador", null, "SET NULL");
  return modelos;
}

module.exports = definirModelos;
