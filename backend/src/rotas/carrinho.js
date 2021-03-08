const { Router } = require("express");
const { executar } = require("../intermediarios/erros");

function criarRotasCarrinho(carrinho, limitar) {
  const rotas = Router();
  const limitarAlteracoes = limitar("carrinho");
  rotas.get("/", executar(carrinho.consultar));
  rotas.delete("/", limitarAlteracoes, executar(carrinho.limpar));
  rotas.post("/itens", limitarAlteracoes, executar(carrinho.adicionar));
  rotas.patch("/itens/:id", limitarAlteracoes, executar(carrinho.atualizar));
  rotas.delete("/itens/:id", limitarAlteracoes, executar(carrinho.remover));
  rotas.put("/cupom", limitar("cupom"), executar(carrinho.aplicarCupom));
  rotas.delete("/cupom", limitarAlteracoes, executar(carrinho.removerCupom));
  rotas.post(
    "/sincronizacao",
    limitarAlteracoes,
    executar(carrinho.sincronizar),
  );
  return rotas;
}

module.exports = criarRotasCarrinho;
