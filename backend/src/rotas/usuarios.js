const { Router } = require("express");
const criarControladorUsuarios = require("../controladores/usuarios");
const { executar } = require("../intermediarios/erros");

function criarRotasUsuarios({ Usuario, servico, limitar }) {
  const rotas = Router();
  const controle = criarControladorUsuarios(Usuario, servico);
  rotas.get("/me", controle.consultar);
  rotas.patch("/me", executar(controle.atualizar));
  rotas.patch("/me/senha", limitar("senha"), executar(controle.alterarSenha));
  return rotas;
}

module.exports = criarRotasUsuarios;
