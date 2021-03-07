const { QueryTypes, Transaction } = require("sequelize");
const { identificarNavegador } = require("../controladores/carrinho");

async function expurgarCarrinhos(banco, segredo, retencaoDias, lote = 200) {
  let removidos = 0;
  let ultimoId = "0";
  const corte = new Date(Date.now() - retencaoDias * 86400000);
  let linhas;
  do {
    linhas = await banco.transaction(
      { isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
      async (transaction) => {
        const sessoes = await banco.query(
          `
        SELECT id, dados->>'origemCarrinho' AS origem FROM sessoes
        WHERE expira_em > CURRENT_TIMESTAMP
      `,
          { type: QueryTypes.SELECT, transaction },
        );
        // Inclui a sessão revogada durante a transição do login e a origem da sessão sucessora.
        const protegidos = sessoes.flatMap(({ id, origem }) => [
          identificarNavegador(segredo, id),
          ...(origem ? [origem] : []),
        ]);
        return banco.query(
          `
        WITH lote AS (
          SELECT c.id FROM carrinhos c
          WHERE c.usuario_id IS NULL AND c.atualizado_em < $corte AND c.id > $ultimoId
            AND NOT (c.navegador_hash = ANY($protegidos::char(64)[]))
            AND NOT EXISTS (SELECT 1 FROM revisoes_checkout r WHERE r.carrinho_id = c.id)
            AND NOT EXISTS (SELECT 1 FROM cotacoes_frete f JOIN revisoes_checkout r ON r.cotacao_id = f.id
              WHERE f.carrinho_id = c.id)
          ORDER BY c.id LIMIT $lote FOR UPDATE OF c SKIP LOCKED
        )
        DELETE FROM carrinhos c USING lote WHERE c.id = lote.id RETURNING c.id
      `,
          {
            bind: { corte, ultimoId, protegidos, lote },
            type: QueryTypes.SELECT,
            transaction,
          },
        );
      },
    );
    removidos += linhas.length;
    ultimoId = linhas.reduce(
      (maior, { id }) => (BigInt(id) > BigInt(maior) ? id : maior),
      ultimoId,
    );
  } while (linhas.length === lote);
  return removidos;
}

module.exports = expurgarCarrinhos;
