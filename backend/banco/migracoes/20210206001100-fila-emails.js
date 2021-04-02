module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction((transaction) => interfaceBanco.sequelize.query(`
      CREATE TABLE fila_emails (
        id bigserial PRIMARY KEY,
        chave varchar(120) NOT NULL UNIQUE,
        tipo varchar(35) NOT NULL,
        estado varchar(15) NOT NULL DEFAULT 'pendente'
          CHECK (estado IN ('pendente', 'processando', 'aceito', 'falha', 'incerto', 'descartado')),
        conteudo bytea,
        tentativas smallint NOT NULL DEFAULT 0 CHECK (tentativas BETWEEN 0 AND 4),
        proxima_tentativa_em timestamptz NOT NULL DEFAULT statement_timestamp(),
        reservado_ate timestamptz,
        codigo_falha varchar(40),
        criado_em timestamptz NOT NULL DEFAULT statement_timestamp(),
        finalizado_em timestamptz,
        expira_em timestamptz NOT NULL,
        CHECK ((conteudo IS NOT NULL) = (estado IN ('pendente', 'processando'))),
        CHECK ((reservado_ate IS NOT NULL) = (estado = 'processando')),
        CHECK ((finalizado_em IS NULL) = (estado IN ('pendente', 'processando')))
      );
      CREATE INDEX fila_emails_pendentes ON fila_emails (proxima_tentativa_em, id) WHERE estado = 'pendente';
      CREATE INDEX fila_emails_em_processamento ON fila_emails (reservado_ate) WHERE estado = 'processando';
    `, { transaction }));
  },

  async down(interfaceBanco) {
    await interfaceBanco.dropTable("fila_emails");
  },
};
