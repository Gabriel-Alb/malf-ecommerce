const { idValido } = require("../validacoes/fretes");
const { validarAtualizacao, validarFiltros } = require("../validacoes/pedidos");

module.exports = (pedidos, contexto, podeSolicitarEstorno) => {
  const id = (requisicao) => idValido(requisicao.params.id, "pedidoId");
  const financeiroAdministrativo = (pedido, usuario) => {
    if (pedido.financeiro)
      pedido.financeiro.podeSolicitarEstorno = podeSolicitarEstorno(usuario);
    return pedido;
  };
  return {
    listar: (administrativo) => async (requisicao, resposta) => {
      resposta.json(
        await pedidos.listar(
          administrativo ? null : requisicao.usuario.id,
          validarFiltros(requisicao.query, administrativo),
        ),
      );
    },
    consultar: (administrativo) => async (requisicao, resposta) => {
      const pedido = await pedidos.detalhe(
        id(requisicao),
        administrativo ? null : requisicao.usuario.id,
      );
      resposta.json(
        administrativo
          ? financeiroAdministrativo(pedido, requisicao.usuario)
          : pedido,
      );
    },
    async cancelar(requisicao, resposta) {
      resposta.json(
        await pedidos.alterar(
          id(requisicao),
          requisicao.usuario,
          contexto(requisicao),
          { situacao: "cancelado" },
        ),
      );
    },
    async atualizar(requisicao, resposta) {
      const pedido = await pedidos.alterar(
        id(requisicao),
        requisicao.usuario,
        contexto(requisicao),
        validarAtualizacao(requisicao.body),
        true,
      );
      resposta.json(financeiroAdministrativo(pedido, requisicao.usuario));
    },
  };
};
