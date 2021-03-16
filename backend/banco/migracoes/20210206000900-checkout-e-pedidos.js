module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transaction) => {
      await interfaceBanco.sequelize.query(
        `
        ALTER TABLE revisoes_checkout
          ALTER COLUMN forma_pagamento DROP NOT NULL,
          ADD COLUMN cupom jsonb,
          ADD COLUMN frete jsonb,
          ADD COLUMN total_centavos integer CHECK (total_centavos = subtotal_centavos::bigint - desconto_centavos + frete_centavos);
        ALTER TABLE pedidos
          ALTER COLUMN forma_pagamento DROP NOT NULL,
          DROP CONSTRAINT pedidos_situacao_check,
          ADD CONSTRAINT pedidos_situacao_check CHECK (situacao IN
            ('aguardando-pagamento','pago','preparando','aguardando-envio','enviado','entregue','cancelado','expirado'));
        ALTER TABLE pagamentos ALTER COLUMN forma DROP NOT NULL;
        CREATE INDEX pedidos_cupons_comprometidos ON pedidos (cupom_id, usuario_id)
          WHERE situacao = 'aguardando-pagamento' AND cupom_id IS NOT NULL;
      `,
        { transaction },
      );
    });
  },

  async down(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transaction) => {
      // O rollback exige que pedidos sem forma de pagamento tenham sido tratados previamente.
      await interfaceBanco.sequelize.query(
        `
        DROP INDEX pedidos_cupons_comprometidos;
        ALTER TABLE pagamentos ALTER COLUMN forma SET NOT NULL;
        ALTER TABLE pedidos
          ALTER COLUMN forma_pagamento SET NOT NULL,
          DROP CONSTRAINT pedidos_situacao_check,
          ADD CONSTRAINT pedidos_situacao_check CHECK (situacao IN
            ('aguardando-pagamento','pago','preparando','aguardando-envio','enviado','entregue','cancelado'));
        ALTER TABLE revisoes_checkout
          ALTER COLUMN forma_pagamento SET NOT NULL,
          DROP COLUMN cupom, DROP COLUMN frete, DROP COLUMN total_centavos;
      `,
        { transaction },
      );
    });
  },
};
