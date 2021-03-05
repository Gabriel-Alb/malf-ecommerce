const { Router } = require("express");
const { executar } = require("../intermediarios/erros");

function criarRotasCupons(cupons) {
  const rotas = Router();
  rotas.get("/", executar(cupons.listar));
  rotas.get("/:id", executar(cupons.consultar));
  rotas.post("/", executar(cupons.criar));
  rotas.put("/:id", executar(cupons.editar));
  return rotas;
}

module.exports = criarRotasCupons;
