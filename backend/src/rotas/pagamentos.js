const { executar } = require("../intermediarios/erros");
const { WEBHOOK } = require("../servicos/pagamentos");

function registrarNotificacao(api, pagamentos, limitar, json) {
  api.post(
    WEBHOOK,
    limitar("notificacoes-pagamento"),
    json,
    executar(pagamentos.notificar),
  );
}

function registrarPagamentos(api, pagamentos, limitar) {
  api.get("/pagamentos/formas", executar(pagamentos.formas));
  api.get("/pagamentos/retorno/:resultado/:id", executar(pagamentos.retorno));
  api.get("/pedidos/:id/pagamento", executar(pagamentos.consultar));
  api.post(
    "/pedidos/:id/pagamento",
    limitar("pagamentos"),
    executar(pagamentos.iniciar),
  );
  api.post(
    "/pedidos/:id/pagamento/reconciliacao",
    limitar("pagamentos"),
    executar(pagamentos.reconciliar),
  );
  api.get("/administracao/financeiro", executar(pagamentos.listarFinanceiro));
  api.post(
    "/administracao/pedidos/:id/pagamento/reconciliacao",
    limitar("pagamentos"),
    executar(pagamentos.reconciliarAdministrativamente),
  );
  api.post(
    "/administracao/pedidos/:id/pagamento/solicitacao-estorno",
    limitar("pagamentos"),
    executar(pagamentos.solicitarEstorno),
  );
}

module.exports = { registrarNotificacao, registrarPagamentos };
