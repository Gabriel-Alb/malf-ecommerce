const { TIPOS_EMAIL } = require("./notificacoes-email");
const { randomBytes } = require("crypto");
const { Op, QueryTypes, Transaction } = require("sequelize");
const { bloquearEstoque, movimentarReservado } = require("./estoque");
const { sessaoObrigatoria } = require("../intermediarios/autenticacao");
const ErroAplicacao = require("../utilitarios/erros");
const { historicoFinanceiro } = require("./financeiro");
const { criarExpedicao, EM_CURSO } = require("./expedicao");

const PASSOS_EXPEDICAO = {
  pago: "preparando",
  preparando: "aguardando-envio",
  "aguardando-envio": "enviado",
  enviado: "entregue",
};
const naoEncontrado = () =>
  new ErroAplicacao(404, "recurso-inexistente", "Pedido não encontrado.");
const transicaoInvalida = () =>
  new ErroAplicacao(
    409,
    "transicao-invalida",
    "Esta alteração não é permitida para o pedido.",
  );

function podeLiberar(pedido, pagamento, envio) {
  if (
    pedido.situacao !== "aguardando-pagamento" ||
    !pagamento ||
    envio?.situacao !== "pendente"
  )
    return false;
  if (pagamento.provedor === "mercado_pago") {
    return (
      !pagamento.aprovadoEm &&
      ["pendente", "em-analise", "recusado", "cancelado", "expirado"].includes(
        pagamento.situacao,
      )
    );
  }
  return (
    pagamento.situacao === "pendente" &&
    !pagamento.provedor &&
    !pagamento.referenciaExterna
  );
}

function podeAvancarEnvio(pedido, pagamento, envio) {
  if (pedido.situacao === "enviado")
    return EM_CURSO.includes(envio?.situacao);
  return envio?.situacao === "pendente" &&
    pagamento?.situacao === "aprovado" && !pagamento.divergencia;
}

function resumir(pedido, pagamento, envio, administrativo) {
  return {
    id: String(pedido.id),
    numero: pedido.numero,
    criadoEm: pedido.criadoEm,
    situacao: pedido.situacao,
    situacaoPagamento: pagamento?.situacao ?? null,
    situacaoEnvio: envio?.situacao ?? null,
    cliente: { nome: pedido.cliente.nome },
    totalCentavos: pedido.totalCentavos,
    total: pedido.totalCentavos / 100,
    podeCancelar: podeLiberar(pedido, pagamento, envio),
    ...(administrativo
      ? {
          divergenciaFinanceira: Boolean(pagamento?.divergencia),
          situacoesPermitidas: [
            ...(podeLiberar(pedido, pagamento, envio) ? ["cancelado"] : []),
            ...(podeAvancarEnvio(pedido, pagamento, envio) &&
            PASSOS_EXPEDICAO[pedido.situacao]
              ? [PASSOS_EXPEDICAO[pedido.situacao]]
              : []),
          ],
        }
      : {}),
  };
}

function detalhar(pedido, administrativo) {
  const { pagamento, envio, itens } = pedido;
  const resumo = resumir(pedido, pagamento, envio, administrativo);
  const { nome, email, telefone } = pedido.cliente;
  const prazos = itens.map(({ reserva }) => reserva?.expiraEm).filter(Boolean);
  return {
    ...resumo,
    cliente: administrativo ? { nome, email, telefone } : resumo.cliente,
    endereco: pedido.endereco,
    frete: pedido.frete,
    cupom: pedido.codigoCupom,
    subtotalCentavos: pedido.subtotalCentavos,
    descontoCentavos: pedido.descontoCentavos,
    freteCentavos: pedido.freteCentavos,
    subtotal: pedido.subtotalCentavos / 100,
    desconto: pedido.descontoCentavos / 100,
    formaPagamento: pedido.formaPagamento,
    parcelas: pedido.parcelas,
    rastreamento: envio?.codigoRastreamento ?? "",
    reservaExpiraEm: prazos.length ? new Date(Math.min(...prazos)) : null,
    itens: itens.map((item) => ({
      produtoId: String(item.produtoIdentificador),
      variacaoId:
        item.variacaoIdentificador && String(item.variacaoIdentificador),
      nome: item.nome,
      sku: item.sku,
      cor: item.cor,
      tamanho: item.tamanho,
      quantidade: item.quantidade,
      precoCentavos: item.precoCentavos,
      preco: item.precoCentavos / 100,
    })),
  };
}

function criarServicoPedidos(banco, { reservaMs, validarSessao, emails } = {}) {
  const {
    Usuario,
    Pedido,
    ItemPedido,
    ReservaEstoque,
    VariacaoProduto,
    Pagamento,
    Envio,
    Cupom,
    RegistroAuditoria,
  } = banco.models;
  const expedicao = criarExpedicao(banco);

  async function criar(usuario, compra, snapshot, agora, transaction) {
    const opcoes = { transaction };
    const expiraEm = new Date(agora.getTime() + reservaMs);
    const numero = "MALF-" + randomBytes(12).toString("hex").toUpperCase();
    const endereco = { ...snapshot.endereco };
    delete endereco.id;
    delete endereco.versao;
    delete endereco.identificacao;
    const pedido = await Pedido.create(
      {
        numero,
        usuarioId: usuario.id,
        cliente: { nome: usuario.nome, email: usuario.email },
        endereco,
        cupomId: snapshot.cupom?.id ?? null,
        codigoCupom: snapshot.cupom?.codigo ?? null,
        frete: snapshot.frete,
        subtotalCentavos: snapshot.subtotalCentavos,
        descontoCentavos: snapshot.descontoCentavos,
        freteCentavos: snapshot.freteCentavos,
        totalCentavos: snapshot.totalCentavos,
        parcelas: 1,
      },
      opcoes,
    );
    const itens = await ItemPedido.bulkCreate(
      compra.itens.map(({ variacao, quantidade }, i) => {
        const { produto, tamanho, cor } = variacao;
        return {
          pedidoId: pedido.id,
          produtoId: produto.id,
          variacaoId: variacao.id,
          produtoIdentificador: produto.id,
          variacaoIdentificador: variacao.id,
          nome: produto.nome,
          sku: variacao.sku ?? produto.sku,
          tamanho,
          cor: cor ?? produto.cor,
          quantidade,
          precoCentavos: compra.linhas[i].precoCentavos,
        };
      }),
      opcoes,
    );
    await movimentarReservado(
      compra.estoque,
      new Map(
        itens.map(({ variacaoId, quantidade }) => [
          String(variacaoId),
          quantidade,
        ]),
      ),
      transaction,
    );
    await ReservaEstoque.bulkCreate(
      itens.map(({ id, variacaoId, quantidade }) => ({
        itemPedidoId: id,
        variacaoId,
        quantidade,
        expiraEm,
        criadoEm: agora,
      })),
      opcoes,
    );
    const pagamento = await Pagamento.create(
      { pedidoId: pedido.id, valorCentavos: pedido.totalCentavos, parcelas: 1 },
      opcoes,
    );
    const envio = await Envio.create(
      { pedidoId: pedido.id, modalidade: snapshot.codigoFrete },
      opcoes,
    );
    await emails?.pedido(TIPOS_EMAIL.PEDIDO, pedido, transaction);
    return {
      ...resumir(pedido, pagamento, envio, false),
      reservaExpiraEm: expiraEm,
    };
  }

  async function listar(usuarioId, filtros) {
    const {
      pagina,
      porPagina,
      busca,
      situacao,
      pagamento,
      inicio,
      fim,
      divergencia,
    } = filtros;
    const where = usuarioId == null ? {} : { usuarioId };
    if (situacao) where.situacao = situacao;
    if (inicio || fim)
      where.criadoEm = {
        ...(inicio ? { [Op.gte]: inicio } : {}),
        ...(fim ? { [Op.lt]: fim } : {}),
      };
    if (busca) {
      const termo = "%" + busca.replace(/[\\%_]/g, "\\$&") + "%";
      where[Op.or] = [
        { numero: { [Op.iLike]: termo } },
        banco.where(banco.literal("cliente ->> 'nome'"), Op.iLike, termo),
        banco.where(banco.literal("cliente ->> 'email'"), Op.iLike, termo),
      ];
    }
    const financeiro = {
      ...(pagamento ? { situacao: pagamento } : {}),
      ...(divergencia ? { divergencia: { [Op.ne]: null } } : {}),
    };
    const filtrarFinanceiro = Boolean(pagamento || divergencia);
    const { count, rows } = await Pedido.findAndCountAll({
      where,
      limit: porPagina,
      offset: (pagina - 1) * porPagina,
      order: [
        ["criadoEm", "DESC"],
        ["id", "DESC"],
      ],
      include: [
        {
          association: "pagamento",
          required: filtrarFinanceiro,
          ...(filtrarFinanceiro ? { where: financeiro } : {}),
        },
        { association: "envio" },
      ],
    });
    return {
      itens: rows.map((p) =>
        resumir(p, p.pagamento, p.envio, usuarioId == null),
      ),
      pagina,
      porPagina,
      total: count,
    };
  }

  async function detalhe(id, usuarioId, transaction) {
    if (!transaction)
      return banco.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
        (transacao) => detalhe(id, usuarioId, transacao));
    const pedido = await Pedido.findOne({
      where: { id, ...(usuarioId == null ? {} : { usuarioId }) },
      transaction,
      include: [
        "pagamento",
        "envio",
        { association: "itens", include: ["reserva"] },
      ],
      order: [[{ model: ItemPedido, as: "itens" }, "id", "ASC"]],
    });
    if (!pedido) throw naoEncontrado();
    const resposta = detalhar(pedido, usuarioId == null);
    resposta.expedicao = await expedicao.consultar(pedido, usuarioId == null, transaction);
    if (resposta.expedicao?.bloqueio) resposta.situacoesPermitidas = [];
    if (usuarioId != null || !pedido.pagamento) return resposta;
    const {
      forma,
      situacao,
      pagamentoExterno,
      valorCentavos,
      aprovadoEm,
      motivo,
      divergencia,
      provedor,
      contextoProvedor,
      conciliadoEm,
      composicaoProvedor,
    } = pedido.pagamento;
    return {
      ...resposta,
      financeiro: {
        forma,
        situacao,
        pagamentoExterno,
        valorCentavos,
        aprovadoEm,
        motivo,
        divergencia,
        provedor,
        ambiente: contextoProvedor?.ambiente ?? null,
        conciliadoEm,
        composicaoProvedor,
        composicaoPedido: {
          brutoCentavos: pedido.subtotalCentavos, descontoCentavos: pedido.descontoCentavos,
          freteCentavos: pedido.freteCentavos, totalCentavos: pedido.totalCentavos,
        },
        ...(await historicoFinanceiro(banco, pedido.pagamento, transaction)),
      },
    };
  }

  async function reservarAlteracao(id, usuarioId, transaction) {
    const opcoes = { transaction, lock: transaction.LOCK.UPDATE };
    const pedido = await Pedido.findOne({
      ...opcoes,
      where: { id, ...(usuarioId == null ? {} : { usuarioId }) },
    });
    if (!pedido) throw naoEncontrado();
    const pagamento = await Pagamento.findOne({
      ...opcoes,
      where: { pedidoId: id },
    });
    const envio = await Envio.findOne({ ...opcoes, where: { pedidoId: id } });
    return { pedido, pagamento, envio };
  }

  async function liberar(estado, situacao, agora, transaction) {
    const { pedido, pagamento, envio } = estado;
    if (!podeLiberar(pedido, pagamento, envio)) return false;
    const opcoes = { transaction };
    const itens = await ItemPedido.findAll({
      ...opcoes,
      attributes: ["id"],
      where: { pedidoId: pedido.id },
    });
    const where = {
      itemPedidoId: itens.map(({ id }) => id),
      situacao: "ativa",
    };
    const reservas = await ReservaEstoque.findAll({ ...opcoes, where });
    if (
      situacao === "expirado" &&
      (!reservas.length || reservas.some(({ expiraEm }) => expiraEm > agora))
    )
      return false;
    const referencias = await VariacaoProduto.findAll({
      ...opcoes,
      attributes: ["id", "produtoId"],
      where: { id: reservas.map(({ variacaoId }) => variacaoId) },
    });
    const estoque = await bloquearEstoque(banco, referencias, transaction);
    const bloqueadas = await ReservaEstoque.findAll({
      ...opcoes,
      where,
      order: [["id", "ASC"]],
      lock: transaction.LOCK.UPDATE,
    });
    if (pedido.cupomId)
      await Cupom.findByPk(pedido.cupomId, {
        ...opcoes,
        lock: transaction.LOCK.UPDATE,
      });
    const quantidades = new Map();
    for (const { variacaoId, quantidade } of bloqueadas) {
      const id = String(variacaoId);
      quantidades.set(id, (quantidades.get(id) ?? 0) - quantidade);
    }
    await movimentarReservado(estoque, quantidades, transaction);
    await ReservaEstoque.update(
      { situacao: "liberada", finalizadaEm: agora },
      { ...opcoes, where: { id: bloqueadas.map(({ id }) => id) } },
    );
    await pagamento.update(
      {
        situacao:
          situacao === "expirado" && pagamento.provedor === "mercado_pago"
            ? "expirado"
            : "cancelado",
      },
      opcoes,
    );
    await envio.update({ situacao: "cancelado" }, opcoes);
    await expedicao.registrar(envio, situacao, agora, transaction);
    await pedido.update({ situacao }, opcoes);
    return true;
  }

  async function expedir(
    { pedido, pagamento, envio },
    { situacao, rastreamento, postadoEm },
    agora,
    transaction,
    usuarioId,
  ) {
    if (
      !podeAvancarEnvio(pedido, pagamento, envio) ||
      PASSOS_EXPEDICAO[pedido.situacao] !== situacao ||
      await expedicao.motivoBloqueio(pedido, envio, transaction)
    )
      throw transicaoInvalida();
    const opcoes = { transaction };
    let tipo = situacao;
    let ocorridoEm = agora;
    if (situacao === "enviado") {
      if (!rastreamento || (postadoEm && (postadoEm > agora || postadoEm < pedido.criadoEm)))
        throw transicaoInvalida();
      tipo = "postado";
      ocorridoEm = postadoEm || agora;
      await envio.update({
        situacao: "postado", codigoRastreamento: rastreamento, postadoEm: ocorridoEm,
        responsavelId: usuarioId,
      }, opcoes);
    } else if (situacao === "entregue") {
      await envio.update({ situacao: "entregue", entregueEm: agora }, opcoes);
    } else if (situacao === "aguardando-envio") tipo = "embalado";
    await pedido.update({ situacao }, opcoes);
    await expedicao.registrar(envio, tipo, ocorridoEm, transaction, usuarioId);
    if (situacao === "enviado" && emails) {
      await emails.pedido(TIPOS_EMAIL.EXPEDICAO, pedido, transaction);
      await emails.pedido(TIPOS_EMAIL.RASTREAMENTO, pedido, transaction, envio.codigoRastreamento);
    }
  }

  function auditar(pedido, anterior, usuarioId, transaction) {
    return RegistroAuditoria.create(
      {
        usuarioId,
        tipoRecurso: "pedido",
        recursoId: String(pedido.id),
        acao: "pedido-atualizado",
        detalhes: { anterior, situacao: pedido.situacao },
      },
      { transaction },
    );
  }

  async function validarOperador(usuario, contexto, administrativo, transaction) {
    const ator = await Usuario.findByPk(usuario.id, {
      transaction,
      lock: transaction.LOCK.NO_KEY_UPDATE,
    });
    if (!ator?.ativo || ator.versaoSessao !== usuario.versaoSessao)
      throw sessaoObrigatoria();
    if (administrativo && ator.perfil !== "administrador")
      throw new ErroAplicacao(403, "permissao-insuficiente", "Acesso administrativo necessário.");
    await validarSessao(contexto, transaction);
  }

  async function sincronizarRastreamento(id, usuario, contexto, correios) {
    const codigo = await expedicao.codigoParaSincronizar(id);
    const rastro = await correios.rastrear(codigo);
    return banco.transaction(async (transaction) => {
      await validarOperador(usuario, contexto, true, transaction);
      const estado = await reservarAlteracao(id, null, transaction);
      await expedicao.aplicarRastreamento(estado, rastro, transaction);
      return detalhe(id, null, transaction);
    });
  }

  async function alterar(id, usuario, contexto, dados, administrativo = false) {
    const usuarioId = administrativo ? null : usuario.id;
    return banco.transaction(async (transaction) => {
      await validarOperador(usuario, contexto, administrativo, transaction);
      const estado = await reservarAlteracao(id, usuarioId, transaction);
      const anterior = estado.pedido.situacao;
      const agora = new Date();
      if (
        dados.situacao !== "enviado" &&
        dados.rastreamento &&
        dados.rastreamento !== estado.envio?.codigoRastreamento
      )
        throw transicaoInvalida();
      if (dados.situacao === anterior) {
        if (
          (dados.rastreamento && dados.rastreamento !== estado.envio?.codigoRastreamento) ||
          (dados.postadoEm && dados.postadoEm.getTime() !== estado.envio?.postadoEm?.getTime())
        )
          throw transicaoInvalida();
        return detalhe(id, usuarioId, transaction);
      }
      if (dados.situacao === "cancelado") {
        if (!(await liberar(estado, "cancelado", agora, transaction)))
          throw transicaoInvalida();
      } else if (administrativo) {
        await expedir(estado, dados, agora, transaction, usuario.id);
      } else {
        throw transicaoInvalida();
      }
      if (dados.situacao === "cancelado") await emails?.pedido(TIPOS_EMAIL.CANCELAMENTO, estado.pedido, transaction);
      await auditar(estado.pedido, anterior, usuario.id, transaction);
      return detalhe(id, usuarioId, transaction);
    });
  }

  async function expirar(agora = new Date()) {
    let cursor = "0";
    let expirados = 0;
    for (;;) {
      const candidatos = await banco.query(
        "SELECT p.id FROM pedidos p JOIN pagamentos g ON g.pedido_id = p.id JOIN envios e ON e.pedido_id = p.id " +
          "WHERE p.id > $cursor AND p.situacao = 'aguardando-pagamento' AND e.situacao = 'pendente' " +
          "AND ((g.situacao = 'pendente' AND g.provedor IS NULL AND g.referencia_externa IS NULL) OR " +
          "(g.provedor = 'mercado_pago' AND g.aprovado_em IS NULL)) AND EXISTS (" +
          "SELECT 1 FROM itens_pedidos i JOIN reservas_estoque r ON r.item_pedido_id = i.id " +
          "WHERE i.pedido_id = p.id AND r.situacao = 'ativa' AND r.expira_em <= $agora) ORDER BY p.id LIMIT 100",
        { bind: { cursor, agora }, type: QueryTypes.SELECT },
      );
      if (!candidatos.length) return expirados;
      for (const { id } of candidatos) {
        const expirado = await banco.transaction(async (transaction) => {
          const estado = await reservarAlteracao(id, null, transaction);
          const anterior = estado.pedido.situacao;
          if (!(await liberar(estado, "expirado", agora, transaction)))
            return false;
          await auditar(estado.pedido, anterior, null, transaction);
          return true;
        });
        if (expirado) expirados++;
      }
      cursor = candidatos[candidatos.length - 1].id;
    }
  }

  return {
    criar,
    listar,
    detalhe,
    alterar,
    expirar,
    reservarAlteracao,
    liberar,
    listarExpedicao: expedicao.listar,
    sincronizarRastreamento,
    registrarBloqueio: (envio, transaction) =>
      expedicao.registrar(envio, "bloqueado", new Date(), transaction),
  };
}

module.exports = criarServicoPedidos;
