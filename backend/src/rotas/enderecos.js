const { Router } = require("express");
const { executar } = require("../intermediarios/erros");
const { exigirUsuario } = require("../intermediarios/autenticacao");

module.exports = (enderecos, carregarUsuario, limitar) => {
  const rotas = Router();
  const limitarAlteracao = limitar("enderecos");
  rotas.get("/cep/:cep", limitar("cep"), executar(enderecos.consultarCep));
  rotas.use(carregarUsuario, exigirUsuario);
  rotas.get("/", executar(enderecos.listar));
  rotas.post("/", limitarAlteracao, executar(enderecos.cadastrar));
  rotas.patch("/:id", limitarAlteracao, executar(enderecos.editar));
  rotas.delete("/:id", limitarAlteracao, executar(enderecos.remover));
  rotas.put("/:id/principal", limitarAlteracao, executar(enderecos.principal));
  return rotas;
};
