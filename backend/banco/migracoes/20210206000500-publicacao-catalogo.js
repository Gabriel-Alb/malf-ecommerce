module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction((transacao) =>
      interfaceBanco.sequelize.query(
        `
        ALTER TABLE categorias ADD COLUMN ativo boolean NOT NULL DEFAULT true;
        CREATE UNIQUE INDEX categorias_rotulo_unico ON categorias (lower(btrim(rotulo)));
        ALTER TABLE produtos ADD COLUMN publicado boolean NOT NULL DEFAULT true,
          ADD COLUMN excluido_em timestamptz,
          ADD CONSTRAINT produtos_excluidos_invisiveis CHECK (excluido_em IS NULL OR (NOT ativo AND NOT publicado));
        ALTER TABLE variacoes_produtos ADD COLUMN retirada_em timestamptz,
          ADD CONSTRAINT variacoes_retiradas_inativas CHECK (retirada_em IS NULL OR (NOT ativo AND reservado = 0));
        CREATE INDEX imagens_produtos_por_endereco ON imagens_produtos (endereco);
      `,
        { transaction: transacao },
      ),
    );
  },

  async down(interfaceBanco) {
    await interfaceBanco.sequelize.transaction((transacao) =>
      interfaceBanco.sequelize.query(
        `
        ALTER TABLE variacoes_produtos DROP CONSTRAINT variacoes_retiradas_inativas, DROP COLUMN retirada_em;
        DROP INDEX imagens_produtos_por_endereco;
        ALTER TABLE produtos DROP CONSTRAINT produtos_excluidos_invisiveis, DROP COLUMN excluido_em, DROP COLUMN publicado;
        DROP INDEX categorias_rotulo_unico;
        ALTER TABLE categorias DROP COLUMN ativo;
      `,
        { transaction: transacao },
      ),
    );
  },
};
