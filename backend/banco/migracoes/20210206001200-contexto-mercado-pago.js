module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transaction) => {
      await interfaceBanco.sequelize.query(
        "ALTER TABLE pagamentos ADD COLUMN contexto_provedor jsonb;" +
          "ALTER TABLE eventos_pagamentos ADD COLUMN escopo_provedor varchar(48), ADD COLUMN tentar_apos timestamptz;",
        { transaction },
      );
    });
  },
  async down(interfaceBanco) {
    await interfaceBanco.sequelize.transaction(async (transaction) => {
      await interfaceBanco.sequelize.query(
        "ALTER TABLE eventos_pagamentos DROP COLUMN escopo_provedor, DROP COLUMN tentar_apos;" +
          "ALTER TABLE pagamentos DROP COLUMN contexto_provedor;",
        { transaction },
      );
    });
  },
};
