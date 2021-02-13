const { DataTypes: Tipos } = require("sequelize");

module.exports = (definir) => {
  definir("Categoria", "categorias", {
    id: { type: Tipos.STRING(64), allowNull: false, primaryKey: true },
    rotulo: { type: Tipos.STRING(100), allowNull: false },
    ativo: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: true },
  });

  definir("Produto", "produtos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    categoriaId: { type: Tipos.STRING(64), allowNull: false },
    nome: { type: Tipos.STRING(160), allowNull: false },
    sku: { type: Tipos.STRING(64), allowNull: false },
    cor: { type: Tipos.STRING(80) },
    descricao: { type: Tipos.TEXT, allowNull: false },
    caracteristicas: {
      type: Tipos.ARRAY(Tipos.TEXT),
      allowNull: false,
      defaultValue: [],
    },
    precoCentavos: { type: Tipos.INTEGER, allowNull: false },
    precoOriginalCentavos: { type: Tipos.INTEGER },
    destaque: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: false },
    ativo: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: true },
    publicado: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: true },
    excluidoEm: { type: Tipos.DATE },
    estoqueVersao: { type: Tipos.INTEGER, allowNull: false, defaultValue: 0 },
    pesoGr: { type: Tipos.INTEGER },
    comprimentoMm: { type: Tipos.INTEGER },
    larguraMm: { type: Tipos.INTEGER },
    alturaMm: { type: Tipos.INTEGER },
  });

  definir("ImagemProduto", "imagens_produtos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    produtoId: { type: Tipos.BIGINT, allowNull: false },
    endereco: { type: Tipos.TEXT, allowNull: false },
    textoAlternativo: {
      type: Tipos.STRING(180),
      allowNull: false,
      defaultValue: "",
    },
    posicao: { type: Tipos.INTEGER, allowNull: false },
  });

  definir("VariacaoProduto", "variacoes_produtos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    produtoId: { type: Tipos.BIGINT, allowNull: false },
    tamanho: { type: Tipos.STRING(32), allowNull: false },
    cor: { type: Tipos.STRING(80) },
    sku: { type: Tipos.STRING(64) },
    estoque: { type: Tipos.INTEGER, allowNull: false, defaultValue: 0 },
    reservado: { type: Tipos.INTEGER, allowNull: false, defaultValue: 0 },
    retiradaEm: { type: Tipos.DATE },
    precoCentavos: { type: Tipos.INTEGER },
    ativo: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: true },
    pesoGr: { type: Tipos.INTEGER },
    comprimentoMm: { type: Tipos.INTEGER },
    larguraMm: { type: Tipos.INTEGER },
    alturaMm: { type: Tipos.INTEGER },
  });

  definir("Cupom", "cupons", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    codigo: { type: Tipos.STRING(48), allowNull: false },
    percentualPontosBase: { type: Tipos.INTEGER },
    descontoCentavos: { type: Tipos.INTEGER },
    minimoCentavos: { type: Tipos.INTEGER, allowNull: false, defaultValue: 0 },
    maximoUsos: { type: Tipos.INTEGER },
    maximoUsosPorCliente: { type: Tipos.INTEGER },
    usos: { type: Tipos.INTEGER, allowNull: false, defaultValue: 0 },
    iniciaEm: { type: Tipos.DATE },
    expiraEm: { type: Tipos.DATE },
    ativo: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: true },
  });
};
