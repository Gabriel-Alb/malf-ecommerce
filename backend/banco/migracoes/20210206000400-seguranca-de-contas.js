module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction((transaction) =>
      interfaceBanco.sequelize.query(
        `
      ALTER TABLE usuarios ADD COLUMN versao_sessao integer NOT NULL DEFAULT 0;
      CREATE INDEX sessoes_por_usuario ON sessoes ((dados ->> 'usuarioId')) WHERE revogado_em IS NULL;

      CREATE FUNCTION revogar_sessoes_da_conta() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.senha_hash IS DISTINCT FROM OLD.senha_hash
          OR NEW.perfil IS DISTINCT FROM OLD.perfil
          OR NEW.ativo IS DISTINCT FROM OLD.ativo
          OR NEW.email IS DISTINCT FROM OLD.email THEN
          NEW.versao_sessao := OLD.versao_sessao + 1;
          UPDATE sessoes
            SET dados = NULL, revogado_em = CURRENT_TIMESTAMP, atualizado_em = CURRENT_TIMESTAMP
            WHERE revogado_em IS NULL AND dados ->> 'usuarioId' = OLD.id::text;
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER usuarios_revogar_sessoes
        BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION revogar_sessoes_da_conta();

      CREATE TABLE limites_autenticacao (
        chave char(64) PRIMARY KEY,
        tentativas integer NOT NULL,
        expira_em timestamptz NOT NULL
      );
      CREATE INDEX limites_autenticacao_por_expiracao ON limites_autenticacao (expira_em);
    `,
        { transaction },
      ),
    );
  },

  async down(interfaceBanco) {
    await interfaceBanco.sequelize.transaction((transaction) =>
      interfaceBanco.sequelize.query(
        `
      DROP TABLE limites_autenticacao;
      DROP TRIGGER usuarios_revogar_sessoes ON usuarios;
      DROP FUNCTION revogar_sessoes_da_conta();
      DROP INDEX sessoes_por_usuario;
      ALTER TABLE usuarios DROP COLUMN versao_sessao;
    `,
        { transaction },
      ),
    );
  },
};
