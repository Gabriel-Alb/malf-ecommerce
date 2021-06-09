const { Op, col, fn, literal, where: condicao } = require("sequelize");
const ErroAplicacao = require("../utilitarios/erros");
const { motivosDisponiveis, INATIVAS, CANCELAVEIS_CLIENTE, transicoes } = require("./regras-pos-venda");
const { saldoLivre } = require("./estoque");

const inexistente = () => new ErroAplicacao(404, "recurso-inexistente", "Solicitação de pós-venda não encontrada.");
const naoElegivel = () => new ErroAplicacao(409, "pedido-inelegivel", "Este pedido ainda não tem entrega confirmada para iniciar uma solicitação.");

function resumoPosVenda(solicitacao, administrativo) {
  const { id, pedido, tipo, motivo, situacao, criadoEm, reembolsoCentavos, reembolsoExternoId } = solicitacao;
  return {
    id: String(id),
    pedidoId: String(pedido.id),
    pedidoNumero: pedido.numero,
    ...(administrativo ? { cliente: { nome: pedido.cliente.nome, email: pedido.cliente.email } } : {}),
    tipo,
    motivo,
    situacao,
    criadoEm,
    reembolsoCentavos,
    reembolsoExternoId,
  };
}

function detalhar(solicitacao, administrativo) {
  const {
    observacoes, instrucoes, codigoPostagem, codigoRastreamento, codigoSubstituicao,
    reservadaEm, conferidaEm, descobertoEm, itens, historico,
  } = solicitacao;
  return {
    ...resumoPosVenda(solicitacao, administrativo),
    observacoes, instrucoes, codigoPostagem, codigoRastreamento, codigoSubstituicao,
    reservadaEm, conferidaEm, descobertoEm,
    podeCancelar: !administrativo && CANCELAVEIS_CLIENTE.includes(solicitacao.situacao),
    transicoes: administrativo ? transicoes(solicitacao) : [],
    itens: itens.map((item) => {
      const { nome, sku, tamanho, cor, precoCentavos } = item.itemOriginal;
      const { id, itemPedidoId, quantidade, variacaoSubstituicaoId, substituicao, quantidadeRevenda, subtotalLiquidoCentavos, freteCentavos } = item;
      return {
        id: String(id), itemPedidoId: String(itemPedidoId), nome, sku, tamanho, cor, precoCentavos,
        quantidade, variacaoSubstituicaoId, substituicao, quantidadeRevenda, subtotalLiquidoCentavos, freteCentavos,
      };
    }),
    historico: historico.map(({ id, situacaoAnterior, situacao, justificativa, criadoEm, administrador, usuarioId, dados }) => ({
      id: String(id), situacaoAnterior, situacao, justificativa, criadoEm,
      ...(administrativo ? { administrador, usuarioId, dados } : {}),
    })),
  };
}

function criarConsultaPosVenda(banco, diasComercial) {
  const { Pedido, ItemPedido, Envio, Produto, VariacaoProduto, SolicitacaoPosVenda, ItemSolicitacaoPosVenda, HistoricoPosVenda } = banco.models;

  function escopoPedido(usuarioId) {
    return { model: Pedido, as: "pedido", required: true, ...(usuarioId ? { where: { usuarioId } } : {}) };
  }

  async function consultar(id, usuarioId, transaction) {
    const solicitacao = await SolicitacaoPosVenda.findByPk(id, { include: [escopoPedido(usuarioId)], transaction });
    if (!solicitacao) throw inexistente();
    return solicitacao;
  }

  function consultarItens(solicitacaoId, transaction) {
    return ItemSolicitacaoPosVenda.findAll({
      where: { solicitacaoId },
      include: ["itemOriginal"],
      order: [["id", "ASC"]],
      transaction,
    });
  }

  async function detalhe(id, usuarioId, transaction) {
    const solicitacao = await consultar(id, usuarioId, transaction);
    const historico = await HistoricoPosVenda.findAll({
      where: { solicitacaoId: id },
      order: [["id", "ASC"]],
      transaction,
    });
    const itens = await consultarItens(id, transaction);
    return detalhar({ ...solicitacao.get(), itens, historico }, !usuarioId);
  }

  async function listar(usuarioId, { pagina, porPagina, busca, situacao, tipo, inicio, fim }) {
    const filtro = {};
    if (tipo) filtro.tipo = tipo;
    if (inicio || fim)
      filtro.criadoEm = { ...(inicio ? { [Op.gte]: inicio } : {}), ...(fim ? { [Op.lt]: fim } : {}) };
    if (busca && !usuarioId) {
      const campos = [
        col("pedido.numero"),
        literal("(\"pedido\".\"cliente\"->>'nome')"),
        literal("(\"pedido\".\"cliente\"->>'email')"),
        literal("CAST(\"SolicitacaoPosVenda\".\"id\" AS text)"),
      ];
      filtro[Op.or] = campos.map((campo) =>
        condicao(fn("strpos", fn("lower", campo), busca.toLowerCase()), { [Op.gt]: 0 }),
      );
    }
    const { count, rows } = await SolicitacaoPosVenda.findAndCountAll({
      where: { ...filtro, ...(situacao ? { situacao } : {}) },
      include: [escopoPedido(usuarioId)],
      order: [["criadoEm", "DESC"], ["id", "DESC"]],
      offset: (pagina - 1) * porPagina,
      limit: porPagina,
    });
    const saida = { itens: rows.map((linha) => resumoPosVenda(linha, !usuarioId)), total: count, pagina, porPagina };
    if (!usuarioId) {
      const contagens = await SolicitacaoPosVenda.findAll({
        attributes: ["situacao", [fn("COUNT", col("SolicitacaoPosVenda.id")), "total"]],
        where: filtro,
        include: [{ ...escopoPedido(null), attributes: [] }],
        group: [col("SolicitacaoPosVenda.situacao")],
        raw: true,
      });
      saida.resumo = Object.fromEntries(contagens.map(({ situacao, total }) => [situacao, Number(total)]));
    }
    return saida;
  }

  async function consumo(pedidoId, transaction) {
    const linhas = await ItemSolicitacaoPosVenda.findAll({
      attributes: ["itemPedidoId", "quantidade", "unidadesLiquido", "unidadesFrete"],
      where: { pedidoId },
      include: [{ association: "solicitacao", attributes: [], where: { situacao: { [Op.notIn]: INATIVAS } } }],
      transaction,
    });
    const porItem = new Map();
    for (const linha of linhas) {
      const id = String(linha.itemPedidoId);
      const totais = porItem.get(id) || { quantidade: 0, unidadesLiquido: 0, unidadesFrete: 0 };
      totais.quantidade += linha.quantidade;
      totais.unidadesLiquido += linha.unidadesLiquido;
      totais.unidadesFrete += linha.unidadesFrete;
      porItem.set(id, totais);
    }
    return porItem;
  }

  async function inventario(pedidoId, transaction) {
    const itens = await ItemPedido.findAll({ where: { pedidoId }, order: [["id", "ASC"]], transaction });
    const usados = await consumo(pedidoId, transaction);
    return { itens, usados };
  }

  async function entrega(pedido, transaction) {
    const envio = await Envio.findOne({ where: { pedidoId: pedido.id }, transaction });
    return pedido.situacao === "entregue" && envio?.situacao === "entregue" ? envio.entregueEm : null;
  }

  async function elegibilidade(pedidoId, usuarioId) {
    const pedido = await Pedido.findOne({ where: { id: pedidoId, usuarioId } });
    if (!pedido) throw inexistente();
    const entregueEm = await entrega(pedido);
    const motivos = motivosDisponiveis(entregueEm, new Date(), diasComercial);
    if (!motivos.length) return { motivos, itens: [] };
    const { itens, usados } = await inventario(pedidoId);
    const variacoes = await VariacaoProduto.findAll({
      where: { produtoId: itens.map((item) => item.produtoId).filter(Boolean), ativo: true, retiradaEm: null },
      include: [{ model: Produto, as: "produto", attributes: [], where: { excluidoEm: null } }],
      order: [["id", "ASC"]],
    });
    return {
      entregueEm,
      motivos,
      itens: itens.map(({ id, nome, sku, tamanho, cor, quantidade, produtoId }) => ({
        id: String(id), nome, sku, tamanho, cor,
        quantidadeDisponivel: quantidade - (usados.get(String(id))?.quantidade || 0),
        variacoes: variacoes.filter((linha) => String(linha.produtoId) === String(produtoId) && saldoLivre(linha) > 0)
          .map((linha) => ({ id: String(linha.id), tamanho: linha.tamanho, cor: linha.cor, disponivel: saldoLivre(linha) })),
      })).filter(({ quantidadeDisponivel }) => quantidadeDisponivel > 0),
    };
  }

  async function pedidosElegiveis(usuarioId, { pagina, porPagina }) {
    const { count, rows } = await Pedido.findAndCountAll({
      attributes: ["id", "numero", "criadoEm"],
      where: {
        usuarioId,
        situacao: "entregue",
        [Op.and]: literal(
          "EXISTS (SELECT 1 FROM itens_pedidos o WHERE o.pedido_id = \"Pedido\".id AND o.quantidade > " +
          "COALESCE((SELECT SUM(i.quantidade) FROM itens_solicitacoes_pos_venda i " +
          "JOIN solicitacoes_pos_venda s ON s.id = i.solicitacao_id " +
          "WHERE i.item_pedido_id = o.id AND s.situacao NOT IN ('recusada','cancelada')), 0))",
        ),
      },
      include: [{
        association: "envio", attributes: ["entregueEm"], required: true,
        where: { situacao: "entregue", entregueEm: { [Op.lte]: new Date() } },
      }],
      order: [["id", "DESC"]],
      offset: (pagina - 1) * porPagina,
      limit: porPagina,
    });
    return {
      itens: rows.map(({ id, numero, criadoEm, envio }) => ({ id: String(id), numero, criadoEm, entregueEm: envio.entregueEm })),
      total: count, pagina, porPagina,
    };
  }

  return { consultar, consultarItens, detalhe, listar, inventario, entrega, elegibilidade, pedidosElegiveis };
}

module.exports = { criarConsultaPosVenda, inexistente, naoElegivel };
