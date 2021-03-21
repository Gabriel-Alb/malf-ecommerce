const agendarRotina = require("../utilitarios/agendar-rotina");
const criarServicoPedidos = require("./pedidos");
const { criarServicoPagamentos } = require("./pagamentos");

const BLOQUEIOS = { expiracao: 1, reconciliacao: 2 };
const ESPACO_BLOQUEIOS = 1296124998;

async function executarComBloqueio(banco, rotina, executar) {
  const conexoes = banco.connectionManager;
  const conexao = await conexoes.getConnection({ type: "write" });
  const parametros = [ESPACO_BLOQUEIOS, rotina];
  let liberar = false;
  let reutilizar = false;
  try {
    const { rows } = await conexao.query(
      "SELECT pg_try_advisory_lock($1, $2) AS adquirido",
      parametros,
    );
    liberar = rows[0].adquirido;
    reutilizar = true;
    if (liberar) return await executar();
  } finally {
    try {
      if (liberar) {
        reutilizar = false;
        const { rows } = await conexao.query(
          "SELECT pg_advisory_unlock($1, $2) AS liberado",
          parametros,
        );
        reutilizar = rows[0].liberado;
      }
    } finally {
      if (reutilizar) await conexoes.releaseConnection(conexao);
      else await conexoes.pool.destroy(conexao);
    }
  }
}

function iniciarRotinasFinanceiras(banco, ambiente, log = console) {
  const pedidos = criarServicoPedidos(banco);
  const pagamentos = criarServicoPagamentos(banco, pedidos, ambiente);
  const { expiracaoMs, reconciliacaoMs } = ambiente.rotinasFinanceiras;
  const pararExpiracao = agendarRotina(
    expiracaoMs,
    () =>
      executarComBloqueio(banco, BLOQUEIOS.expiracao, () => pedidos.expirar()),
    () => log.error("Falha na rotina de expiração de pedidos."),
  );
  const pararReconciliacao = agendarRotina(
    pagamentos.formas().length ? reconciliacaoMs : 0,
    () =>
      executarComBloqueio(banco, BLOQUEIOS.reconciliacao, () =>
        pagamentos.reconciliar((tipo, id, codigo) =>
          log.error("Falha na conciliação financeira", tipo, id, codigo),
        ),
      ),
    () => log.error("Falha na rotina de conciliação financeira."),
  );
  return () => Promise.all([pararExpiracao(), pararReconciliacao()]);
}

module.exports = { BLOQUEIOS, executarComBloqueio, iniciarRotinasFinanceiras };
