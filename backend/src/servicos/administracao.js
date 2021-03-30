const { QueryTypes } = require("sequelize");

async function consultarPainel(banco) {
  const [painel] = await banco.query(
    `
    WITH estoque AS (
      SELECT p.id, COALESCE(SUM(v.estoque - v.reservado), 0) AS unidades,
        COALESCE(BOOL_OR(v.estoque - v.reservado <= 3), true) AS baixo
      FROM produtos p LEFT JOIN variacoes_produtos v ON v.produto_id = p.id AND v.ativo
      WHERE p.excluido_em IS NULL
      GROUP BY p.id
    ), vendas AS (
      SELECT p.id::text AS id, p.numero, jsonb_build_object('nome', p.cliente ->> 'nome') AS cliente,
        p.criado_em AS "criadoEm", p.total_centavos::numeric / 100 AS total
      FROM pedidos p JOIN pagamentos g ON g.pedido_id = p.id AND g.situacao = 'aprovado'
    ), ultimo_estado AS (
      SELECT DISTINCT ON (g.id, e.dados ->> 'id') g.id AS pagamento_id,
        e.dados ->> 'situacao' AS situacao, (e.dados ->> 'valor')::bigint AS valor,
        COALESCE((e.dados ->> 'reembolsado')::bigint, 0) AS reembolsado,
        BOOL_OR(e.dados ->> 'aprovado' IS NOT NULL OR e.dados ->> 'situacao' IN ('aprovado','estornado','estorno-parcial'))
          OVER (PARTITION BY g.id, e.dados ->> 'id') AS aprovado
      FROM eventos_pagamentos e JOIN pagamentos g ON g.id = e.pagamento_id
      WHERE e.provedor = 'mercado_pago' AND e.tipo = 'confirmacao'
        AND e.dados ->> 'id' IS NOT NULL AND e.dados ->> 'valor' IS NOT NULL
      ORDER BY g.id, e.dados ->> 'id', e.id DESC
    ), cobrancas AS (
      SELECT situacao, valor,
        CASE WHEN situacao = 'estornado' THEN valor ELSE reembolsado END AS estornado
      FROM ultimo_estado WHERE aprovado
    ), financeiro AS (
      SELECT COALESCE(SUM(valor), 0) AS bruto, COALESCE(SUM(estornado), 0) AS estornado,
        COALESCE(SUM(valor - estornado) FILTER (WHERE situacao = 'contestado'), 0) AS contestado
      FROM cobrancas
    )
    SELECT jsonb_build_object(
      'produtos', (SELECT COUNT(*) FROM estoque),
      'unidadesEstoque', (SELECT COALESCE(SUM(unidades), 0) FROM estoque),
      'estoqueBaixoOuEsgotado', (SELECT COUNT(*) FROM estoque WHERE baixo),
      'unidadesVendidas', (SELECT COALESCE(SUM(i.quantidade), 0) FROM itens_pedidos i
        JOIN pagamentos g ON g.pedido_id = i.pedido_id AND g.situacao = 'aprovado'),
      'receita', (SELECT COALESCE(SUM(total), 0) FROM vendas),
      'valorBrutoConfirmadoCentavos', (SELECT bruto FROM financeiro),
      'valorEstornadoCentavos', (SELECT estornado FROM financeiro),
      'valorContestadoCentavos', (SELECT contestado FROM financeiro),
      'saldoConfirmadoCentavos', (SELECT bruto - estornado - contestado FROM financeiro),
      'cobrancasEstornadas', (SELECT COUNT(*) FROM cobrancas WHERE estornado > 0),
      'cobrancasContestadas', (SELECT COUNT(*) FROM ultimo_estado WHERE situacao = 'contestado'),
      'unidadesComReservaConfirmada', (SELECT COALESCE(SUM(quantidade), 0) FROM reservas_estoque WHERE situacao = 'confirmada'),
      'pedidosEmExcecaoFinanceira', (SELECT COUNT(*) FROM pedidos WHERE situacao = 'excecao-financeira'),
      'pedidosAguardandoPagamento', (SELECT COUNT(*) FROM pedidos WHERE situacao = 'aguardando-pagamento'),
      'pedidosPendentesEnvio', (SELECT COUNT(*) FROM pedidos WHERE situacao = 'aguardando-envio'),
      'pagamentosDivergentes', (SELECT COUNT(*) FROM pagamentos WHERE divergencia IS NOT NULL),
      'pagamentosEstornados', (SELECT COUNT(*) FROM pagamentos WHERE situacao IN ('estornado', 'estorno-parcial')),
      'pagamentosContestados', (SELECT COUNT(*) FROM pagamentos WHERE situacao = 'contestado')
    ) AS indicadores,
    (SELECT COUNT(*)::integer FROM notificacoes WHERE NOT lida) AS "notificacoesNaoLidas",
    ARRAY(SELECT to_jsonb(vendas) FROM vendas ORDER BY "criadoEm" DESC, id::bigint DESC LIMIT 5) AS "vendasRecentes",
    ARRAY(SELECT jsonb_build_object(
      'id', n.id::text, 'tipoDestino', CASE WHEN n.produto_id IS NULL THEN 'pedido' ELSE 'produto' END,
      'destinoId', COALESCE(n.produto_id, n.pedido_id)::text, 'titulo', n.titulo,
      'mensagem', n.mensagem, 'criadoEm', n.criado_em, 'lida', n.lida
    ) FROM notificacoes n ORDER BY n.criado_em DESC, n.id DESC LIMIT 4) AS "notificacoesRecentes"
  `,
    { type: QueryTypes.SELECT },
  );
  return painel;
}

module.exports = consultarPainel;
