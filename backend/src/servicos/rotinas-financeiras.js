const agendarRotina = require("../utilitarios/agendar-rotina");
const criarServicoPedidos = require("./pedidos");
const { criarServicoPagamentos } = require("./pagamentos");

const BLOQUEIOS = { expiracao: 1, reconciliacao: 2, avisos: 3 };
const INTERVALO_AVISOS_MS = 5000;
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
  const ativo = pagamentos.formas().length > 0;
  const registrarErro = (tipo, id, codigo) =>
    log.error("Falha na conciliação financeira", tipo, id, codigo);
  const pararAvisos = agendarRotina(
    ativo && ambiente.pagamento.protocolo === "webhook" ? INTERVALO_AVISOS_MS : 0,
    () => executarComBloqueio(banco, BLOQUEIOS.avisos, () => pagamentos.processarAvisos(registrarErro)),
    () => log.error("Falha na rotina de avisos de pagamento."),
  );
  const pararReconciliacao = agendarRotina(
    ativo ? reconciliacaoMs : 0,
    () =>
      executarComBloqueio(banco, BLOQUEIOS.reconciliacao, () =>
        pagamentos.reconciliar(registrarErro),
      ),
    () => log.error("Falha na rotina de conciliação financeira."),
  );
  return () => Promise.all([pararExpiracao(), pararAvisos(), pararReconciliacao()]);
}

module.exports = { BLOQUEIOS, executarComBloqueio, iniciarRotinasFinanceiras };
