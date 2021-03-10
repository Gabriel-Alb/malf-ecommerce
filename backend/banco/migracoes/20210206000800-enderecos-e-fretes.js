module.exports = {
  up: (consulta) =>
    consulta.sequelize.transaction((transaction) =>
      consulta.sequelize.query(
        `
    ALTER TABLE enderecos ADD COLUMN destinatario varchar(100),
      ADD COLUMN identificacao varchar(60), ADD COLUMN principal boolean NOT NULL DEFAULT false,
      ADD COLUMN versao integer NOT NULL DEFAULT 0 CHECK (versao >= 0);
    UPDATE enderecos e SET destinatario = u.nome FROM usuarios u WHERE e.usuario_id = u.id;
    ALTER TABLE enderecos ALTER COLUMN destinatario SET NOT NULL;
    UPDATE enderecos SET principal = true
      WHERE id IN (SELECT DISTINCT ON (usuario_id) id FROM enderecos ORDER BY usuario_id, id);
    CREATE UNIQUE INDEX enderecos_principais_por_conta ON enderecos (usuario_id) WHERE principal;
    CREATE INDEX carrinhos_visitantes_por_atualizacao ON carrinhos (atualizado_em, id) WHERE usuario_id IS NULL;
  `,
        { transaction },
      ),
    ),
  down: (consulta) =>
    consulta.sequelize.transaction((transaction) =>
      consulta.sequelize.query(
        `
    DROP INDEX carrinhos_visitantes_por_atualizacao, enderecos_principais_por_conta;
    ALTER TABLE enderecos DROP COLUMN destinatario, DROP COLUMN identificacao,
      DROP COLUMN principal, DROP COLUMN versao;
  `,
        { transaction },
      ),
    ),
};
