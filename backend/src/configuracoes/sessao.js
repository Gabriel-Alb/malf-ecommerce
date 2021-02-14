const sessao = require("express-session");
const { QueryTypes } = require("sequelize");

class ArmazenamentoSessoes extends sessao.Store {
  constructor(banco, duracao) {
    super();
    this.banco = banco;
    this.duracao = duracao;
  }

  get(id, concluir) {
    const sql = `
      SELECT dados FROM sessoes
      WHERE id = $id AND revogado_em IS NULL AND expira_em > CURRENT_TIMESTAMP
    `;
    this.banco
      .query(sql, { bind: { id }, type: QueryTypes.SELECT })
      .then(
        ([registro]) => concluir(null, registro ? registro.dados : null),
        concluir,
      );
  }

  set(id, dados, concluir) {
    const sql = `
      INSERT INTO sessoes (id, dados, expira_em)
      SELECT $id::varchar, $dados::jsonb, $expiracao::timestamptz
      WHERE $expiracao::timestamptz > CURRENT_TIMESTAMP
      ON CONFLICT (id) DO UPDATE SET dados = EXCLUDED.dados, expira_em = EXCLUDED.expira_em,
        atualizado_em = CURRENT_TIMESTAMP
      WHERE sessoes.revogado_em IS NULL AND sessoes.expira_em > CURRENT_TIMESTAMP
    `;
    this.banco
      .query(sql, {
        bind: {
          id,
          dados: JSON.stringify(dados),
          expiracao: dados.cookie.expires,
        },
      })
      .then(() => concluir(), concluir);
  }

  touch(id, dados, concluir) {
    const sql = `
      UPDATE sessoes SET expira_em = GREATEST(expira_em, $expiracao::timestamptz),
        atualizado_em = CURRENT_TIMESTAMP
      WHERE id = $id AND revogado_em IS NULL AND expira_em > CURRENT_TIMESTAMP
    `;
    this.banco
      .query(sql, { bind: { id, expiracao: dados.cookie.expires } })
      .then(() => concluir(), concluir);
  }

  destroy(id, concluir) {
    const sql = `
      INSERT INTO sessoes (id, expira_em, revogado_em)
      VALUES ($id, $expiracao, CURRENT_TIMESTAMP)
      ON CONFLICT (id) DO UPDATE SET dados = NULL, expira_em = GREATEST(sessoes.expira_em, EXCLUDED.expira_em),
        revogado_em = CURRENT_TIMESTAMP, atualizado_em = CURRENT_TIMESTAMP
    `;
    const expiracao = new Date(Date.now() + this.duracao).toISOString();
    this.banco
      .query(sql, { bind: { id, expiracao } })
      .then(() => concluir(), concluir);
  }

  limparExpiradas() {
    return this.banco.query(
      "DELETE FROM sessoes WHERE expira_em <= CURRENT_TIMESTAMP",
    );
  }
}

function configurarSessao(ambiente, armazenamento) {
  if (!armazenamento) throw new Error("Configure o armazenamento de sessões.");
  return sessao({
    store: armazenamento,
    name: "malf.sid",
    secret: ambiente.segredo,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: ambiente.cookieSeguro,
      sameSite: "lax",
      path: "/api/v1",
      maxAge: ambiente.duracaoSessao,
    },
  });
}

module.exports = { ArmazenamentoSessoes, configurarSessao };
