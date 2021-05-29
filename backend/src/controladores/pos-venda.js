const { idValido } = require("../validacoes/fretes");
const { invalidar } = require("../validacoes/produtos");
const { chaveOperacao, validarFiltros, validarMovimentacao, validarSolicitacao } = require("../validacoes/pos-venda");

module.exports = (servico) => {
  const id = (requisicao) => idValido(requisicao.params.id, "id");
  const titular = (requisicao, administrativo) => administrativo ? null : requisicao.usuario.id;
  return {
    async pedidosElegiveis(requisicao, resposta) {
      resposta.json(await servico.pedidosElegiveis(requisicao.usuario.id, validarFiltros(requisicao.query)));
    },
    async elegibilidade(requisicao, resposta) {
      resposta.json(await servico.elegibilidade(id(requisicao), requisicao.usuario.id));
    },
    async criar(requisicao, resposta) {
      const { repetida, detalhe } = await servico.criar(
        id(requisicao), requisicao.usuario, validarSolicitacao(requisicao.body), chaveOperacao(requisicao),
      );
      resposta.status(repetida ? 200 : 201).json(detalhe);
    },
    listar: (administrativo) => async (requisicao, resposta) => {
      resposta.json(await servico.listar(titular(requisicao, administrativo), validarFiltros(requisicao.query)));
    },
    detalhe: (administrativo) => async (requisicao, resposta) => {
      resposta.json(await servico.detalhe(id(requisicao), titular(requisicao, administrativo)));
    },
    rastrear: (administrativo) => async (requisicao, resposta) => {
      const { etapa = "retorno" } = requisicao.query;
      if (!["retorno", "substituicao"].includes(etapa)) invalidar("etapa", "Selecione a etapa de rastreamento.");
      resposta.json(await servico.rastrear(id(requisicao), titular(requisicao, administrativo), etapa));
    },
    async cancelar(requisicao, resposta) {
      resposta.json(await servico.movimentar(
        id(requisicao), requisicao.usuario, { situacao: "cancelada" }, chaveOperacao(requisicao), false,
      ));
    },
    async movimentar(requisicao, resposta) {
      resposta.json(await servico.movimentar(
        id(requisicao), requisicao.usuario, validarMovimentacao(requisicao.body), chaveOperacao(requisicao), true,
      ));
    },
  };
};
