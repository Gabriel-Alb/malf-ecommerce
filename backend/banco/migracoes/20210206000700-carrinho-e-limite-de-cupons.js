module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transacao) => {
      await interfaceBanco.sequelize.query(
        `
        ALTER TABLE itens_carrinhos ADD COLUMN preco_centavos integer CHECK (preco_centavos >= 0);
        ALTER TABLE cupons ADD COLUMN maximo_usos_por_cliente integer CHECK (maximo_usos_por_cliente > 0);
        CREATE INDEX pedidos_por_cupom_e_cliente ON pedidos (cupom_id, usuario_id)
          WHERE cupom_id IS NOT NULL;
      `,
        { transaction: transacao },
      );
    });
  },

  async down(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transacao) => {
      await interfaceBanco.sequelize.query(
        `
        DROP INDEX pedidos_por_cupom_e_cliente;
        ALTER TABLE cupons DROP COLUMN maximo_usos_por_cliente;
        ALTER TABLE itens_carrinhos DROP COLUMN preco_centavos;
      `,
        { transaction: transacao },
      );
    });
  },
};
