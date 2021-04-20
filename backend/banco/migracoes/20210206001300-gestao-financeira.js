module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transaction) => {
      await interfaceBanco.sequelize.query(
        "ALTER TABLE pagamentos ADD COLUMN composicao_provedor jsonb," +
          " ADD COLUMN conciliado_em timestamptz;" +
          "CREATE INDEX eventos_pagamentos_financeiros ON eventos_pagamentos " +
          "(pagamento_id, tipo, ((dados->>'id')), id DESC) " +
          "WHERE tipo IN ('confirmacao','divergencia','solicitacao-estorno');" +
          "CREATE INDEX pagamentos_periodo_financeiro ON pagamentos (criado_em DESC, id DESC) " +
          "WHERE provedor = 'mercado_pago';",
        { transaction },
      );
    });
  },
  async down(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transaction) => {
      await interfaceBanco.sequelize.query(
        "DROP INDEX pagamentos_periodo_financeiro, eventos_pagamentos_financeiros;" +
          "ALTER TABLE pagamentos DROP COLUMN composicao_provedor, DROP COLUMN conciliado_em;",
        { transaction },
      );
    });
  },
};
