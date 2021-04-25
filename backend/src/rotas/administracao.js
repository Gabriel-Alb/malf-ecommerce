const { Router } = require("express");
const { executar } = require("../intermediarios/erros");
const criarRotasCupons = require("./cupons");
const consultarPainel = require("../servicos/administracao");

function criarRotasAdministracao(
  banco,
  produtos,
  categorias,
  cupons,
  pedidos,
  limitar,
) {
  const rotas = Router();
  rotas.get(
    "/painel",
    executar(async (requisicao, resposta) =>
      resposta.json(await consultarPainel(banco)),
    ),
  );
  rotas.get("/produtos", executar(produtos.listar(true)));
  rotas.get("/produtos/:id", executar(produtos.consultar(true)));
  rotas.post("/produtos", executar(produtos.criar));
  rotas.put("/produtos/:id", executar(produtos.editar));
  rotas.delete("/produtos/:id", executar(produtos.remover));
  rotas.get("/produtos/:id/estoque", executar(produtos.consultarEstoque));
  rotas.put("/produtos/:id/estoque", executar(produtos.salvarEstoque));
  rotas.get("/categorias", executar(categorias.listar));
  rotas.get("/categorias/:id", executar(categorias.consultar));
  rotas.post("/categorias", executar(categorias.criar));
  rotas.put("/categorias/:id", executar(categorias.editar));
  rotas.delete("/categorias/:id", executar(categorias.remover));
  rotas.get("/pedidos", executar(pedidos.listar(true)));
  rotas.get("/pedidos/:id", executar(pedidos.consultar(true)));
  rotas.patch("/pedidos/:id", limitar("pedidos"), executar(pedidos.atualizar));
  rotas.get("/expedicao", executar(pedidos.listarExpedicao));
  rotas.post("/pedidos/:id/rastreamento", limitar("rastreamento"), executar(pedidos.sincronizarRastreamento));
  rotas.use("/cupons", criarRotasCupons(cupons));
  return rotas;
}

module.exports = criarRotasAdministracao;
