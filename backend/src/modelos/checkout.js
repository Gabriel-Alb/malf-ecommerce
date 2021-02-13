const { DataTypes: Tipos } = require("sequelize");

module.exports = (definir) => {
  definir("Carrinho", "carrinhos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    usuarioId: { type: Tipos.BIGINT },
    navegadorHash: { type: Tipos.CHAR(64) },
    cupomId: { type: Tipos.BIGINT },
    versao: { type: Tipos.INTEGER, allowNull: false, defaultValue: 0 },
    encerradoEm: { type: Tipos.DATE },
  });

  definir("ItemCarrinho", "itens_carrinhos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    carrinhoId: { type: Tipos.BIGINT, allowNull: false },
    variacaoId: { type: Tipos.BIGINT, allowNull: false },
    quantidade: { type: Tipos.INTEGER, allowNull: false },
    precoCentavos: { type: Tipos.INTEGER },
  });

  definir("CotacaoFrete", "cotacoes_frete", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    carrinhoId: { type: Tipos.BIGINT },
    produtoId: { type: Tipos.BIGINT },
    navegadorHash: { type: Tipos.CHAR(64) },
    cepOrigem: { type: Tipos.CHAR(8), allowNull: false },
    cepDestino: { type: Tipos.CHAR(8), allowNull: false },
    versaoCarrinho: { type: Tipos.INTEGER },
    pacote: { type: Tipos.JSONB, allowNull: false },
    opcoes: { type: Tipos.JSONB, allowNull: false },
    expiraEm: { type: Tipos.DATE, allowNull: false },
  });

  definir("RevisaoCheckout", "revisoes_checkout", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    carrinhoId: { type: Tipos.BIGINT, allowNull: false },
    cotacaoId: { type: Tipos.BIGINT, allowNull: false },
    versaoCarrinho: { type: Tipos.INTEGER, allowNull: false },
    endereco: { type: Tipos.JSONB, allowNull: false },
    itens: { type: Tipos.JSONB, allowNull: false },
    codigoFrete: { type: Tipos.STRING(16), allowNull: false },
    formaPagamento: { type: Tipos.STRING(10) },
    cupom: { type: Tipos.JSONB },
    frete: { type: Tipos.JSONB },
    totalCentavos: { type: Tipos.INTEGER },
    parcelas: { type: Tipos.SMALLINT, allowNull: false },
    subtotalCentavos: { type: Tipos.INTEGER, allowNull: false },
    descontoCentavos: { type: Tipos.INTEGER, allowNull: false },
    freteCentavos: { type: Tipos.INTEGER, allowNull: false },
    expiraEm: { type: Tipos.DATE, allowNull: false },
    consumidaEm: { type: Tipos.DATE },
  });
};
