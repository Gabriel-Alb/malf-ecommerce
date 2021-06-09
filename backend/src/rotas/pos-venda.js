const { Router } = require("express");
const criarControladorPosVenda = require("../controladores/pos-venda");
const { executar } = require("../intermediarios/erros");

module.exports = ({ servico, limitar }) => {
  const rotas = Router();
  const controle = criarControladorPosVenda(servico);
  rotas.get("/pedidos/:id/pos-venda", executar(controle.elegibilidade));
  rotas.post("/pedidos/:id/pos-venda", limitar("pedidos"), executar(controle.criar));
  rotas.get("/pos-venda", executar(controle.listar(false)));
  rotas.get("/pos-venda/pedidos-elegiveis", executar(controle.pedidosElegiveis));
  rotas.get("/pos-venda/:id", executar(controle.detalhe(false)));
  rotas.get("/pos-venda/:id/rastreamento", limitar("rastreamento"), executar(controle.rastrear(false)));
  rotas.post("/pos-venda/:id/cancelamento", limitar("pedidos"), executar(controle.cancelar));
  rotas.get("/administracao/pos-venda", executar(controle.listar(true)));
  rotas.get("/administracao/pos-venda/:id", executar(controle.detalhe(true)));
  rotas.get("/administracao/pos-venda/:id/rastreamento", limitar("rastreamento"), executar(controle.rastrear(true)));
  rotas.post("/administracao/pos-venda/:id/movimentacoes", limitar("pedidos"), executar(controle.movimentar));
  return rotas;
};
