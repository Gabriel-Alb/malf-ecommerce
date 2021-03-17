const {
  validarRevisao,
  validarConfirmacao,
} = require("../validacoes/checkout");

module.exports = (checkout, contexto) => ({
  async revisar(requisicao, resposta) {
    const dados = validarRevisao(requisicao.body, requisicao.usuario.nome);
    resposta
      .status(201)
      .json(
        await checkout.revisar(contexto(requisicao), requisicao.usuario, dados),
      );
  },
  async confirmar(requisicao, resposta) {
    const dados = validarConfirmacao(
      requisicao.body,
      requisicao.get("Idempotency-Key"),
    );
    const { resultado, repeticao } = await checkout.confirmar(
      contexto(requisicao),
      requisicao.usuario,
      dados,
    );
    resposta.status(repeticao ? 200 : 201).json(resultado);
  },
});
