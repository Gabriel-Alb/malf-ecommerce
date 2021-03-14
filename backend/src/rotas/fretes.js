const { Router } = require("express");
const { executar } = require("../intermediarios/erros");

module.exports = (fretes, carregarUsuario, limitar) => {
  const rotas = Router();
  rotas.post(
    "/fretes/cotacoes",
    carregarUsuario,
    limitar("fretes"),
    executar(fretes.cotar),
  );
  rotas.post(
    "/carrinho/resumo",
    limitar("fretes"),
    executar(fretes.selecionar),
  );
  rotas.get(
    "/pedidos/:id/rastreamento",
    limitar("rastreamento"),
    executar(fretes.rastrear),
  );
  return rotas;
};
