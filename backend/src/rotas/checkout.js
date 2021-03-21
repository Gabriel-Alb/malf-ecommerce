const { Router } = require("express");
const { executar } = require("../intermediarios/erros");

module.exports = (checkout, limitar) => {
  const rotas = Router();
  rotas.post("/revisoes", limitar("checkout"), executar(checkout.revisar));
  return rotas;
};
