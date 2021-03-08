function criarControladorCupons(servico) {
  return {
    async listar(requisicao, resposta) {
      resposta.json(await servico.listar(requisicao.query));
    },
    async consultar(requisicao, resposta) {
      resposta.json(await servico.consultar(requisicao.params.id));
    },
    async criar(requisicao, resposta) {
      resposta
        .status(201)
        .json(
          await servico.salvar(null, requisicao.body, requisicao.usuario.id),
        );
    },
    async editar(requisicao, resposta) {
      resposta.json(
        await servico.salvar(
          requisicao.params.id,
          requisicao.body,
          requisicao.usuario.id,
        ),
      );
    },
  };
}

module.exports = criarControladorCupons;
