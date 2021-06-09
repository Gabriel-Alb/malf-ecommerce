const { Op } = require("sequelize");
const ErroAplicacao = require("../utilitarios/erros");
const { PROVEDOR, centavos, idNumerico } = require("./mercado-pago");
const { estornoPosVendaPendente } = require("./financeiro");

const conflito = (codigo, mensagem) => new ErroAplicacao(409, codigo, mensagem);
const faltouPedido = () => new ErroAplicacao(404, "recurso-inexistente", "Pedido não encontrado.");
const data = (valor) =>
  typeof valor === "string" && Number.isFinite(Date.parse(valor)) ? new Date(valor) : null;
const SOLICITACAO_POS_VENDA = "solicitacao-estorno-pos-venda";
const CONFIRMACAO_POS_VENDA = "estorno-pos-venda-confirmado";
const estornoNaoPermitido = () => conflito(
  "estorno-nao-permitido", "Este pagamento não está disponível para o reembolso solicitado.",
);
const estornoPendente = () => conflito(
  "estorno-pendente", "Conclua o estorno em andamento para registrar outro reembolso neste pagamento.",
);
const estornoNaoConfirmado = () => conflito(
  "estorno-nao-confirmado", "O Mercado Pago ainda não confirmou um reembolso compatível com esta solicitação.",
);

function criarEstornosPosVenda({
  banco, mercadoPago, mesmoEscopo, exigirResponsavel, exigirDisponibilidade, buscarDados, aplicar, auditar,
}) {
  const { Pagamento, EventoPagamento } = banco.models;
  function validarPagamentoPosVenda(pedido, pagamento, consulta, situacoes) {
    if (
      !pagamento || pagamento.provedor !== PROVEDOR || !mesmoEscopo(pagamento.contextoProvedor) ||
      !pagamento.aprovadoEm || pagamento.divergencia || !idNumerico(pagamento.pagamentoExterno) ||
      String(pedido.id) !== String(pagamento.pedidoId) || !situacoes.includes(pagamento.situacao) ||
      (consulta && (
        String(pedido.id) !== String(consulta.pedidoId) ||
        pagamento.pagamentoExterno !== consulta.id ||
        pagamento.referenciaExterna !== consulta.referencia ||
        pagamento.valorCentavos !== consulta.valor ||
        pagamento.valorCentavos !== pedido.totalCentavos
      ))
    ) throw estornoNaoPermitido();
    return pagamento.pagamentoExterno;
  }

  async function consultarEstornoPosVenda({ pedidoId, usuario, reembolsoExternoId }) {
    await banco.transaction((transaction) => exigirResponsavel(usuario, transaction));
    exigirDisponibilidade();
    const pagamento = await Pagamento.findOne({
      where: { pedidoId, provedor: PROVEDOR },
      include: ["pedido"],
    });
    if (!pagamento) throw faltouPedido();
    const situacoes = reembolsoExternoId
      ? ["aprovado", "estorno-parcial", "estornado"] : ["aprovado", "estorno-parcial"];
    const externo = validarPagamentoPosVenda(pagamento.pedido, pagamento, null, situacoes);
    const consulta = await buscarDados(externo, pagamento.referenciaExterna, true);
    if (!consulta) throw estornoNaoPermitido();
    await aplicar(consulta, "conciliacao-pos-venda");
    if (consulta.divergencia || !situacoes.includes(consulta.situacao))
      throw estornoNaoPermitido();
    if (!reembolsoExternoId) return consulta;

    const reembolsoId = idNumerico(reembolsoExternoId);
    if (!reembolsoId) throw estornoNaoConfirmado();
    const remoto = await mercadoPago.consultarReembolso(externo, reembolsoId);
    const valor = centavos(remoto?.amount);
    const criadoEm = data(remoto?.date_created);
    if (idNumerico(remoto?.id) !== reembolsoId ||
        idNumerico(remoto?.payment_id) !== externo ||
        remoto.status !== "approved" || !valor || !criadoEm)
      throw estornoNaoConfirmado();
    return { ...consulta, reembolso: { id: reembolsoId, valor, criadoEm } };
  }

  async function solicitarEstornoPosVenda({ solicitacao, pedido, pagamento, usuario, consulta, transaction }) {
    if (!consulta) throw estornoNaoPermitido();
    const externo = validarPagamentoPosVenda(pedido, pagamento, consulta, ["aprovado", "estorno-parcial"]);
    const { reembolsoCentavos: valor } = solicitacao;
    const reembolsado = pagamento.composicaoProvedor?.reembolsadoCentavos;
    const eventoExterno = SOLICITACAO_POS_VENDA + ":" + solicitacao.id;
    const where = { provedor: PROVEDOR, eventoExterno };
    const evento = await EventoPagamento.findOne({ where, transaction });
    if (evento) {
      if (String(evento.pagamentoId) !== String(pagamento.id) ||
          evento.dados.id !== externo || evento.dados.valor !== valor) throw estornoNaoPermitido();
      return evento;
    }
    if (!Number.isInteger(valor) || valor <= 0 || !Number.isInteger(reembolsado) ||
        reembolsado !== consulta.reembolsado || valor > pagamento.valorCentavos - reembolsado)
      throw estornoNaoPermitido();
    const legado = await EventoPagamento.findOne({
      where: { provedor: PROVEDOR, eventoExterno: "solicitacao-estorno:" + externo }, transaction,
    });
    if (legado || await estornoPosVendaPendente(banco, pagamento.id, externo, transaction))
      throw estornoPendente();
    const dados = {
      id: externo, solicitacaoId: String(solicitacao.id), usuarioId: String(usuario.id), valor, reembolsado,
    };
    const registro = await EventoPagamento.create({
      ...where, pagamentoId: pagamento.id, tipo: SOLICITACAO_POS_VENDA,
      dados, aplicadoEm: new Date(),
    }, { transaction });
    await auditar(pedido, SOLICITACAO_POS_VENDA, dados, transaction, usuario.id);
    return registro;
  }

  async function confirmarEstornoPosVenda({ solicitacao, pedido, pagamento, usuario, consulta, transaction }) {
    if (!consulta?.reembolso) throw estornoNaoConfirmado();
    const externo = validarPagamentoPosVenda(pedido, pagamento, consulta, ["estorno-parcial", "estornado"]);
    const solicitacaoId = String(solicitacao.id);
    const { reembolso } = consulta;
    const where = { provedor: PROVEDOR, eventoExterno: CONFIRMACAO_POS_VENDA + ":" + externo + ":" + reembolso.id };
    const existente = await EventoPagamento.findOne({
      where: {
        provedor: PROVEDOR,
        [Op.or]: [
          { eventoExterno: where.eventoExterno },
          { pagamentoId: pagamento.id, tipo: CONFIRMACAO_POS_VENDA, dados: { [Op.contains]: { solicitacaoId } } },
        ],
      },
      transaction,
    });
    if (existente) {
      if (existente.eventoExterno === where.eventoExterno && existente.dados.solicitacaoId === solicitacaoId &&
          String(existente.pagamentoId) === String(pagamento.id)) return reembolso.id;
      throw estornoNaoConfirmado();
    }
    const registro = await EventoPagamento.findOne({
      where: {
        provedor: PROVEDOR, pagamentoId: pagamento.id,
        eventoExterno: SOLICITACAO_POS_VENDA + ":" + solicitacaoId,
      },
      transaction,
    });
    const reembolsado = pagamento.composicaoProvedor?.reembolsadoCentavos;
    if (!registro || registro.dados.id !== externo || registro.dados.valor !== solicitacao.reembolsoCentavos ||
        reembolso.valor !== registro.dados.valor || reembolso.criadoEm < registro.criadoEm ||
        consulta.reembolsado < registro.dados.reembolsado + reembolso.valor ||
        !Number.isInteger(reembolsado) || reembolsado < consulta.reembolsado)
      throw estornoNaoConfirmado();
    const dados = {
      id: externo, solicitacaoId, reembolsoExternoId: reembolso.id,
      usuarioId: String(usuario.id), valor: reembolso.valor, reembolsado,
    };
    await EventoPagamento.create({
      ...where, pagamentoId: pagamento.id, tipo: CONFIRMACAO_POS_VENDA, dados, aplicadoEm: new Date(),
    }, { transaction });
    await auditar(pedido, CONFIRMACAO_POS_VENDA, dados, transaction, usuario.id);
    return reembolso.id;
  }

  return { consultarEstornoPosVenda, solicitarEstornoPosVenda, confirmarEstornoPosVenda };
}

module.exports = criarEstornosPosVenda;
