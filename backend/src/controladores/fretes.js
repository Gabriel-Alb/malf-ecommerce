const ErroAplicacao = require("../utilitarios/erros");
const { eventosDesdePostagem } = require("../servicos/eventos-correios");
const {
  validarCotacao,
  validarSelecao,
  idValido,
} = require("../validacoes/fretes");

module.exports = (fretes, correios, { Pedido, Envio }, contexto) => ({
  async cotar(requisicao, resposta) {
    resposta.json(
      await fretes.cotar(contexto(requisicao), validarCotacao(requisicao.body)),
    );
  },
  async selecionar(requisicao, resposta) {
    resposta.json(
      await fretes.selecionar(
        contexto(requisicao),
        validarSelecao(requisicao.body),
      ),
    );
  },
  async rastrear(requisicao, resposta) {
    const id = idValido(requisicao.params.id, "pedidoId");
    const pedido = await Pedido.findOne({
      attributes: ["id"],
      where: { id, usuarioId: requisicao.usuario.id },
    });
    if (!pedido)
      throw new ErroAplicacao(
        404,
        "recurso-inexistente",
        "Pedido não encontrado.",
      );
    const envio = await Envio.findOne({
      where: { pedidoId: pedido.id, transportadora: "correios" },
    });
    if (!envio?.codigoRastreamento)
      return resposta.json({ codigo: "", eventos: [] });
    const { codigo, eventos } = await correios.rastrear(envio.codigoRastreamento);
    const eventosDoEnvio = eventosDesdePostagem(eventos, envio.postadoEm);
    return resposta.json({
      codigo,
      situacao: eventosDoEnvio[0]?.descricao,
      eventos: eventosDoEnvio,
    });
  },
});
