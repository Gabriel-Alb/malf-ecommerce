const { filtros } = require("../validacoes/produtos");

function criarControladorProdutos(servico) {
  return {
    listar: (administrativo) => async (requisicao, resposta) =>
      resposta.json(
        await servico.listar(
          filtros(requisicao.query, administrativo),
          administrativo,
        ),
      ),
    consultar: (administrativo) => async (requisicao, resposta) =>
      resposta.json(
        await servico.consultar(requisicao.params.id, administrativo),
      ),
    criar: async (requisicao, resposta) =>
      resposta
        .status(201)
        .json(
          await servico.salvar(null, requisicao.body, requisicao.usuario.id),
        ),
    editar: async (requisicao, resposta) =>
      resposta.json(
        await servico.salvar(
          requisicao.params.id,
          requisicao.body,
          requisicao.usuario.id,
        ),
      ),
    async remover(requisicao, resposta) {
      await servico.remover(requisicao.params.id, requisicao.usuario.id);
      resposta.status(204).end();
    },
    consultarEstoque: async (requisicao, resposta) =>
      resposta.json(await servico.consultarEstoque(requisicao.params.id)),
    salvarEstoque: async (requisicao, resposta) =>
      resposta.json(
        await servico.salvarEstoque(
          requisicao.params.id,
          requisicao.body,
          requisicao.usuario.id,
        ),
      ),
  };
}

module.exports = criarControladorProdutos;
