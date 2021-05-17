module.exports = {
  async up({ sequelize }) {
    await sequelize.transaction((transaction) => sequelize.query(`
      ALTER TABLE transacoes_sociais
        ADD COLUMN contexto_vinculo jsonb,
        ADD COLUMN retorno_hash char(64),
        ADD COLUMN retorno_cifrado text,
        ADD CONSTRAINT transacoes_sociais_retorno_coerente CHECK (
          (retorno_hash IS NULL AND retorno_cifrado IS NULL) OR
          (provedor = 'apple' AND retorno_hash IS NOT NULL
            AND retorno_hash ~ '^[a-f0-9]{64}$' AND retorno_cifrado IS NOT NULL
            AND consumido_em IS NULL)
        );
      CREATE UNIQUE INDEX transacoes_sociais_retorno_unico
        ON transacoes_sociais (retorno_hash) WHERE retorno_hash IS NOT NULL;
    `, { transaction }));
  },
  async down({ sequelize }) {
    await sequelize.transaction((transaction) => sequelize.query(`
      DROP INDEX transacoes_sociais_retorno_unico;
      ALTER TABLE transacoes_sociais
        DROP CONSTRAINT transacoes_sociais_retorno_coerente,
        DROP COLUMN retorno_cifrado,
        DROP COLUMN retorno_hash,
        DROP COLUMN contexto_vinculo;
    `, { transaction }));
  },
};
