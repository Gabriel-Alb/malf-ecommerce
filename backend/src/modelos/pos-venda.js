const { DataTypes: Tipos } = require("sequelize");

module.exports = (definir) => {
  const id = { type: Tipos.BIGINT, primaryKey: true, autoIncrement: true };
  definir("SolicitacaoPosVenda", "solicitacoes_pos_venda", {
    id: { ...id },
    pedidoId: { type: Tipos.BIGINT, allowNull: false },
    tipo: { type: Tipos.STRING(12), allowNull: false },
    motivo: { type: Tipos.STRING(24), allowNull: false },
    situacao: { type: Tipos.STRING(32), allowNull: false },
    descobertoEm: Tipos.DATEONLY,
    observacoes: Tipos.STRING(1500),
    instrucoes: Tipos.STRING(2000),
    codigoPostagem: Tipos.STRING(40),
    codigoRastreamento: Tipos.STRING(13),
    codigoSubstituicao: Tipos.STRING(13),
    rastreamentoDesde: Tipos.DATE,
    substituicaoEnviadaEm: Tipos.DATE,
    reservadaEm: Tipos.DATE,
    conferidaEm: Tipos.DATE,
    reembolsoCentavos: { type: Tipos.INTEGER, allowNull: false },
    reembolsoExternoId: Tipos.STRING(30),
    chaveCriacao: { type: Tipos.CHAR(64), allowNull: false },
    requisicaoHash: { type: Tipos.CHAR(64), allowNull: false },
  });
  definir("ItemSolicitacaoPosVenda", "itens_solicitacoes_pos_venda", {
    id: { ...id },
    solicitacaoId: { type: Tipos.BIGINT, allowNull: false },
    pedidoId: { type: Tipos.BIGINT, allowNull: false },
    itemPedidoId: { type: Tipos.BIGINT, allowNull: false },
    variacaoSubstituicaoId: Tipos.BIGINT,
    substituicao: Tipos.JSONB,
    quantidade: { type: Tipos.INTEGER, allowNull: false },
    unidadesLiquido: { type: Tipos.INTEGER, allowNull: false },
    unidadesFrete: { type: Tipos.INTEGER, allowNull: false },
    subtotalLiquidoCentavos: { type: Tipos.INTEGER, allowNull: false },
    freteCentavos: { type: Tipos.INTEGER, allowNull: false },
    quantidadeRevenda: Tipos.INTEGER,
  });
  definir("HistoricoPosVenda", "historico_pos_venda", {
    id: { ...id },
    solicitacaoId: { type: Tipos.BIGINT, allowNull: false },
    usuarioId: Tipos.BIGINT,
    administrador: Tipos.STRING(100),
    situacaoAnterior: Tipos.STRING(32),
    situacao: { type: Tipos.STRING(32), allowNull: false },
    justificativa: Tipos.STRING(1500),
    dados: { type: Tipos.JSONB, allowNull: false, defaultValue: {} },
    chave: { type: Tipos.CHAR(64), allowNull: false },
    requisicaoHash: { type: Tipos.CHAR(64), allowNull: false },
  }, { updatedAt: false });
};
