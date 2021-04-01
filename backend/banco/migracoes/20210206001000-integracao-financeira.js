module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transaction) => {
      await interfaceBanco.sequelize.query(
        "ALTER TABLE pedidos DROP CONSTRAINT pedidos_situacao_check;" +
          "ALTER TABLE pedidos ADD CONSTRAINT pedidos_situacao_check CHECK (situacao IN " +
          "('aguardando-pagamento','pago','preparando','aguardando-envio','enviado','entregue','cancelado','expirado','excecao-financeira'));" +
          "ALTER TABLE pagamentos ALTER COLUMN situacao TYPE varchar(24), DROP CONSTRAINT pagamentos_situacao_check," +
          " ADD COLUMN preferencia_id varchar(160) UNIQUE, ADD COLUMN endereco_pagamento varchar(512)," +
          " ADD COLUMN preferencia_expira_em timestamptz, ADD COLUMN pagamento_externo varchar(30) UNIQUE," +
          " ADD COLUMN aprovado_em timestamptz, ADD COLUMN atualizado_no_provedor_em timestamptz," +
          " ADD COLUMN motivo varchar(80), ADD COLUMN divergencia varchar(80), ADD COLUMN cupom_consolidado_em timestamptz;" +
          "ALTER TABLE pagamentos ADD CONSTRAINT pagamentos_situacao_check CHECK (situacao IN " +
          "('pendente','em-analise','aprovado','recusado','cancelado','expirado','estornado','estorno-parcial','contestado'));" +
          "ALTER TABLE eventos_pagamentos ADD COLUMN dados jsonb NOT NULL DEFAULT '{}'::jsonb;" +
          "CREATE INDEX pagamentos_reconciliaveis ON pagamentos (id) WHERE provedor = 'mercado_pago';" +
          "CREATE INDEX eventos_pendentes_processamento ON eventos_pagamentos (id) WHERE aplicado_em IS NULL;",
        { transaction },
      );
    });
  },
  async down(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transaction) => {
      await interfaceBanco.sequelize.query(
        "DROP INDEX eventos_pendentes_processamento, pagamentos_reconciliaveis;" +
          "ALTER TABLE eventos_pagamentos DROP COLUMN dados;" +
          "ALTER TABLE pagamentos DROP CONSTRAINT pagamentos_situacao_check," +
          " ADD CONSTRAINT pagamentos_situacao_check CHECK (situacao IN ('pendente','aprovado','recusado','cancelado'))," +
          " DROP COLUMN preferencia_id, DROP COLUMN endereco_pagamento, DROP COLUMN preferencia_expira_em," +
          " DROP COLUMN pagamento_externo, DROP COLUMN aprovado_em, DROP COLUMN atualizado_no_provedor_em," +
          " DROP COLUMN motivo, DROP COLUMN divergencia, DROP COLUMN cupom_consolidado_em;" +
          "ALTER TABLE pagamentos ALTER COLUMN situacao TYPE varchar(12);" +
          "ALTER TABLE pedidos DROP CONSTRAINT pedidos_situacao_check;" +
          "ALTER TABLE pedidos ADD CONSTRAINT pedidos_situacao_check CHECK (situacao IN " +
          "('aguardando-pagamento','pago','preparando','aguardando-envio','enviado','entregue','cancelado','expirado'));",
        { transaction },
      );
    });
  },
};
