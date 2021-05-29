const { Op, QueryTypes, Transaction, literal } = require("sequelize");
const { PROVEDOR } = require("./mercado-pago");

const estornoAberto = `EXISTS (
  SELECT 1 FROM eventos_pagamentos AS solicitacao
  WHERE solicitacao.pagamento_id = "Pagamento".id
    AND (
      (solicitacao.tipo = 'solicitacao-estorno' AND NOT EXISTS (
      SELECT 1 FROM eventos_pagamentos AS confirmacao
      WHERE confirmacao.pagamento_id = solicitacao.pagamento_id
        AND confirmacao.tipo = 'confirmacao'
        AND confirmacao.dados->>'id' = solicitacao.dados->>'id'
        AND confirmacao.dados->>'situacao' = 'estornado'
      ))
      OR (solicitacao.tipo = 'solicitacao-estorno-pos-venda' AND NOT EXISTS (
        SELECT 1 FROM eventos_pagamentos AS confirmacao
        WHERE confirmacao.pagamento_id = solicitacao.pagamento_id
          AND confirmacao.tipo = 'estorno-pos-venda-confirmado'
          AND confirmacao.dados->>'solicitacaoId' = solicitacao.dados->>'solicitacaoId'
      ))
    )
)`;

async function estornoPosVendaPendente(banco, pagamentoId, externo, transaction) {
  const [registro] = await banco.query(`
    SELECT 1
    FROM eventos_pagamentos AS solicitacao
    WHERE solicitacao.pagamento_id = $pagamentoId
      AND solicitacao.tipo = 'solicitacao-estorno-pos-venda'
      AND solicitacao.dados->>'id' = $externo
      AND NOT EXISTS (
        SELECT 1 FROM eventos_pagamentos AS confirmacao
        WHERE confirmacao.pagamento_id = solicitacao.pagamento_id
          AND confirmacao.tipo = 'estorno-pos-venda-confirmado'
          AND confirmacao.dados->>'solicitacaoId' = solicitacao.dados->>'solicitacaoId'
      )
    LIMIT 1
  `, { bind: { pagamentoId, externo }, type: QueryTypes.SELECT, transaction });
  return Boolean(registro);
}

const conciliacaoPendente = `(
  "Pagamento".conciliado_em IS NULL OR "Pagamento".divergencia IS NOT NULL
  OR ("Pagamento".pagamento_externo IS NULL AND "Pagamento".situacao = 'pendente')
)`;

function ultimosEventos(banco, pagamentoId, transaction, confirmados = false) {
  return banco.query(
    "SELECT DISTINCT ON (dados->>'id') id, tipo, dados FROM eventos_pagamentos " +
      "WHERE pagamento_id = $id AND tipo IN ('confirmacao','divergencia') " +
      "AND ($confirmados = false OR tipo = 'confirmacao') ORDER BY dados->>'id', id DESC",
    { bind: { id: pagamentoId, confirmados }, type: QueryTypes.SELECT, transaction },
  );
}

async function listarFinanceiro(banco, escopo, filtros) {
  const { Pagamento } = banco.models;
  const { pagina, porPagina, inicio, fim, pagamento, fila } = filtros;
  const where = { ...escopo, provedor: PROVEDOR, [Op.and]: [] };
  if (inicio || fim)
    where.criadoEm = {
      ...(inicio ? { [Op.gte]: inicio } : {}),
      ...(fim ? { [Op.lt]: fim } : {}),
    };
  if (pagamento) where.situacao = pagamento;
  if (fila === "conciliacao") where[Op.and].push(literal(conciliacaoPendente));
  if (fila === "estorno") where[Op.and].push(literal(estornoAberto));

  const recebido = `"Pagamento".situacao IN ('aprovado','estorno-parcial','estornado')`;
  const campo = (chave) => `("Pagamento".composicao_provedor->>'${chave}')::bigint`;
  const soma = (coluna) => `SUM(${coluna}) FILTER (WHERE ${recebido})::text`;
  const contagem = (condicao) => `COUNT(*) FILTER (WHERE ${condicao})::int`;
  return banco.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async (transaction) => {
    const resumo = await Pagamento.findOne({
      where,
      transaction,
      raw: true,
      attributes: [
        [literal("COUNT(*)::int"), "total"],
        [literal(contagem(conciliacaoPendente)), "pendencias"],
        [literal(contagem(estornoAberto)), "pedidosComEstornoPendente"],
        [literal(contagem(recebido)), "recebidos"],
        [literal(soma('"Pagamento".valor_centavos')), "brutoCentavos"],
        [literal(soma(campo("taxasCentavos"))), "taxasCentavos"],
        [literal(soma(campo("liquidoCentavos"))), "liquidoCentavos"],
        [literal(soma(campo("reembolsadoCentavos"))), "reembolsadoCentavos"],
        [literal(contagem(`${recebido} AND ${campo("taxasCentavos")} IS NOT NULL`)), "comTaxas"],
        [literal(contagem(`${recebido} AND ${campo("liquidoCentavos")} IS NOT NULL`)), "comLiquido"],
        [literal(contagem(`${recebido} AND ${campo("reembolsadoCentavos")} IS NOT NULL`)), "comReembolso"],
      ],
    });
    const registros = await Pagamento.findAll({
      where,
      transaction,
      attributes: [
        "id", "pedidoId", "criadoEm", "situacao", "valorCentavos", "divergencia", "conciliadoEm",
        "pagamentoExterno",
        [literal(estornoAberto), "estornoPendente"],
      ],
      include: [{ association: "pedido", attributes: ["numero"], required: true }],
      order: [["criadoEm", "DESC"], ["id", "DESC"]],
      limit: porPagina,
      offset: (pagina - 1) * porPagina,
    });
    return { itens: registros, total: resumo.total, pagina, porPagina, resumo };
  });
}

async function historicoFinanceiro(banco, pagamento, transaction) {
  const { EventoPagamento, RegistroAuditoria } = banco.models;
  const where = { pagamentoId: pagamento.id };
  const eventos = await EventoPagamento.findAll({
    where,
    attributes: ["id", "tipo", "dados", "criadoEm"],
    order: [["id", "DESC"]],
    limit: 50,
    transaction,
  });
  const conferencias = await RegistroAuditoria.findAll({
    where: { tipoRecurso: "pedido", recursoId: String(pagamento.pedidoId), acao: "conciliacao-solicitada" },
    attributes: ["id", "usuarioId", "criadoEm", "detalhes"],
    order: [["id", "DESC"]],
    limit: 50,
    transaction,
  });
  const historico = [
    ...eventos.map((evento) => evento.toJSON()),
    ...conferencias.map(({ id, usuarioId, criadoEm, detalhes }) => ({
      id: "auditoria-" + id, tipo: "conciliacao-solicitada", criadoEm,
      dados: { usuarioId, divergencia: detalhes.divergencia },
    })),
  ].sort((a, b) => b.criadoEm - a.criadoEm).slice(0, 50);
  const tentativas = await ultimosEventos(banco, pagamento.id, transaction);
  const solicitacoes = await EventoPagamento.findAll({
    where: { ...where, tipo: ["solicitacao-estorno", "solicitacao-estorno-pos-venda"] },
    attributes: ["id", "dados", "criadoEm"],
    order: [["id", "DESC"]],
    transaction,
  });
  const registros = solicitacoes.length
    ? new Map((await ultimosEventos(banco, pagamento.id, transaction, true))
        .map(({ dados }) => [dados.id, dados]))
    : new Map();
  const vinculacoes = solicitacoes.some(({ dados }) => dados.solicitacaoId)
    ? await EventoPagamento.findAll({
      where: { ...where, tipo: "estorno-pos-venda-confirmado" }, attributes: ["dados"], transaction,
    }) : [];
  const confirmados = new Map(vinculacoes.map(({ dados }) => [dados.solicitacaoId, dados.reembolsoExternoId]));
  const auditoriaLegada = solicitacoes.some(({ dados }) => !dados.usuarioId)
    ? await RegistroAuditoria.findAll({
        where: { tipoRecurso: "pedido", recursoId: String(pagamento.pedidoId), acao: "estorno-solicitado" },
        attributes: ["usuarioId", "detalhes"],
        transaction,
      })
    : [];
  const atores = new Map(auditoriaLegada.map(({ usuarioId, detalhes }) => [detalhes.id, usuarioId]));
  return {
    eventos: historico,
    tentativas,
    solicitacoes: solicitacoes.map(({ id, dados, criadoEm }) => {
      const atual = registros.get(dados.id);
      const reembolsado = atual?.reembolsado;
      let situacao = "solicitado";
      const reembolsoExternoId = confirmados.get(dados.solicitacaoId);
      if (reembolsoExternoId || (!dados.solicitacaoId && atual?.situacao === "estornado")) situacao = "efetivado";
      else if (atual?.situacao === "contestado") situacao = "contestado";
      else if (!dados.solicitacaoId && reembolsado > (dados.reembolsado || 0)) situacao = "parcial";
      return {
        id, pagamentoExterno: dados.id, criadoEm, situacao,
        usuarioId: dados.usuarioId ?? atores.get(dados.id) ?? null,
        valorCentavos: dados.valor ?? null,
        ...(dados.solicitacaoId && { solicitacaoId: dados.solicitacaoId, reembolsoExternoId: reembolsoExternoId ?? null }),
      };
    }),
  };
}

module.exports = { listarFinanceiro, historicoFinanceiro, ultimosEventos, estornoAberto, estornoPosVendaPendente };
