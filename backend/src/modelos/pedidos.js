const { DataTypes: Tipos } = require("sequelize");

module.exports = (definir) => {
  definir("Pedido", "pedidos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    numero: { type: Tipos.STRING(40), allowNull: false },
    usuarioId: { type: Tipos.BIGINT },
    cupomId: { type: Tipos.BIGINT },
    codigoCupom: { type: Tipos.STRING(48) },
    cliente: { type: Tipos.JSONB, allowNull: false },
    endereco: { type: Tipos.JSONB, allowNull: false },
    frete: { type: Tipos.JSONB, allowNull: false },
    subtotalCentavos: { type: Tipos.INTEGER, allowNull: false },
    descontoCentavos: { type: Tipos.INTEGER, allowNull: false },
    freteCentavos: { type: Tipos.INTEGER, allowNull: false },
    totalCentavos: { type: Tipos.INTEGER, allowNull: false },
    formaPagamento: { type: Tipos.STRING(10) },
    parcelas: { type: Tipos.SMALLINT, allowNull: false },
    situacao: {
      type: Tipos.STRING(24),
      allowNull: false,
      defaultValue: "aguardando-pagamento",
    },
  });

  definir("ItemPedido", "itens_pedidos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    pedidoId: { type: Tipos.BIGINT, allowNull: false },
    produtoId: { type: Tipos.BIGINT },
    variacaoId: { type: Tipos.BIGINT },
    produtoIdentificador: { type: Tipos.BIGINT, allowNull: false },
    variacaoIdentificador: { type: Tipos.BIGINT },
    nome: { type: Tipos.STRING(160), allowNull: false },
    sku: { type: Tipos.STRING(64), allowNull: false },
    tamanho: { type: Tipos.STRING(32), allowNull: false },
    cor: { type: Tipos.STRING(80) },
    precoCentavos: { type: Tipos.INTEGER, allowNull: false },
    quantidade: { type: Tipos.INTEGER, allowNull: false },
  });

  definir("ReservaEstoque", "reservas_estoque", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    itemPedidoId: { type: Tipos.BIGINT, allowNull: false },
    variacaoId: { type: Tipos.BIGINT, allowNull: false },
    quantidade: { type: Tipos.INTEGER, allowNull: false },
    situacao: {
      type: Tipos.STRING(12),
      allowNull: false,
      defaultValue: "ativa",
    },
    expiraEm: { type: Tipos.DATE, allowNull: false },
    finalizadaEm: { type: Tipos.DATE },
  });

  definir("Pagamento", "pagamentos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    pedidoId: { type: Tipos.BIGINT, allowNull: false },
    provedor: { type: Tipos.STRING(64) },
    referenciaExterna: { type: Tipos.STRING(160) },
    preferenciaId: { type: Tipos.STRING(160) },
    contextoProvedor: { type: Tipos.JSONB },
    enderecoPagamento: { type: Tipos.STRING(512) },
    preferenciaExpiraEm: { type: Tipos.DATE },
    pagamentoExterno: { type: Tipos.STRING(30) },
    aprovadoEm: { type: Tipos.DATE },
    atualizadoNoProvedorEm: { type: Tipos.DATE },
    motivo: { type: Tipos.STRING(80) },
    divergencia: { type: Tipos.STRING(80) },
    composicaoProvedor: { type: Tipos.JSONB },
    conciliadoEm: { type: Tipos.DATE },
    cupomConsolidadoEm: { type: Tipos.DATE },
    forma: { type: Tipos.STRING(10) },
    parcelas: { type: Tipos.SMALLINT, allowNull: false },
    valorCentavos: { type: Tipos.INTEGER, allowNull: false },
    situacao: {
      type: Tipos.STRING(24),
      allowNull: false,
      defaultValue: "pendente",
    },
  });

  definir("EventoPagamento", "eventos_pagamentos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    pagamentoId: { type: Tipos.BIGINT },
    provedor: { type: Tipos.STRING(64), allowNull: false },
    escopoProvedor: { type: Tipos.STRING(48) },
    tentarApos: { type: Tipos.DATE },
    eventoExterno: { type: Tipos.STRING(160), allowNull: false },
    tipo: { type: Tipos.STRING(80), allowNull: false },
    aplicadoEm: { type: Tipos.DATE },
    dados: { type: Tipos.JSONB, allowNull: false, defaultValue: {} },
  });

  definir("Envio", "envios", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    pedidoId: { type: Tipos.BIGINT, allowNull: false },
    transportadora: {
      type: Tipos.STRING(64),
      allowNull: false,
      defaultValue: "correios",
    },
    modalidade: { type: Tipos.STRING(16), allowNull: false },
    codigoRastreamento: { type: Tipos.STRING(13) },
    situacao: {
      type: Tipos.STRING(12),
      allowNull: false,
      defaultValue: "pendente",
    },
    postadoEm: { type: Tipos.DATE },
    entregueEm: { type: Tipos.DATE },
    responsavelId: { type: Tipos.BIGINT },
    rastreamentoAtualizadoEm: { type: Tipos.DATE },
    ultimoEstadoCorreiosEm: { type: Tipos.DATE },
  });

  definir("MovimentacaoEnvio", "movimentacoes_envios", {
    id: { type: Tipos.BIGINT, primaryKey: true, autoIncrement: true },
    envioId: { type: Tipos.BIGINT, allowNull: false },
    chave: { type: Tipos.STRING(100), allowNull: false },
    origem: { type: Tipos.STRING(16), allowNull: false },
    tipo: { type: Tipos.STRING(24), allowNull: false },
    descricao: { type: Tipos.STRING(500) },
    localizacao: { type: Tipos.STRING(380) },
    usuarioId: { type: Tipos.BIGINT },
    ocorridoEm: { type: Tipos.DATE, allowNull: false },
  }, { updatedAt: false });

  definir("IdempotenciaPedido", "idempotencias_pedidos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    escopo: { type: Tipos.STRING(80), allowNull: false },
    chaveHash: { type: Tipos.CHAR(64), allowNull: false },
    requisicaoHash: { type: Tipos.CHAR(64), allowNull: false },
    pedidoId: { type: Tipos.BIGINT, allowNull: false },
    resultado: { type: Tipos.JSONB, allowNull: false },
    expiraEm: { type: Tipos.DATE, allowNull: false },
  });

  definir("Notificacao", "notificacoes", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    produtoId: { type: Tipos.BIGINT },
    pedidoId: { type: Tipos.BIGINT },
    titulo: { type: Tipos.STRING(140), allowNull: false },
    mensagem: { type: Tipos.TEXT, allowNull: false },
    lida: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: false },
  });

  definir("RegistroAuditoria", "registros_auditoria", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    usuarioId: { type: Tipos.BIGINT },
    acao: { type: Tipos.STRING(80), allowNull: false },
    tipoRecurso: { type: Tipos.STRING(64), allowNull: false },
    recursoId: { type: Tipos.STRING(100), allowNull: false },
    detalhes: { type: Tipos.JSONB, allowNull: false, defaultValue: {} },
  });
};
