const { criarServicoEmails, TIPOS_EMAIL } = require("./notificacoes-email");
const { createHash, randomBytes } = require("crypto");
const { Op } = require("sequelize");
const ErroAplicacao = require("../utilitarios/erros");
const { bloquearEstoque, movimentarReservado } = require("./estoque");
const {
  criarMercadoPago,
  idNumerico,
  idPreferencia,
  indisponivel,
  PROVEDOR,
} = require("./mercado-pago");

const criarServicoNotificacoes = require("./notificacoes-pagamento");
const {
  criarServicoPreferencias,
  itensPreferencia,
  enderecoDaPreferencia,
  RETORNOS,
} = require("./preferencias-pagamento");
const {
  estadoFinanceiro,
  composicaoFinanceira,
  foraDeOrdem,
  ESTADOS_COM_RECEBIMENTO,
} = require("./estado-pagamento");

const { listarFinanceiro, ultimosEventos, estornoPosVendaPendente } = require("./financeiro");
const criarEstornosPosVenda = require("./estornos-pos-venda");

const ESTADOS_COM_REPETICAO = ["pendente", "recusado", "cancelado", "expirado"];
const PERIODO_CONFERENCIA = 180 * 24 * 60 * 60 * 1000;
const LOTE = 50;
const WEBHOOK = "/pagamentos/notificacoes/mercado-pago";
const faltouPedido = () =>
  new ErroAplicacao(404, "recurso-inexistente", "Pedido não encontrado.");
const conflito = (codigo, mensagem) => new ErroAplicacao(409, codigo, mensagem);
const chave = (...dados) =>
  createHash("sha256").update(JSON.stringify(dados)).digest("hex");
const data = (valor) =>
  typeof valor === "string" && Number.isFinite(Date.parse(valor))
    ? new Date(valor)
    : null;
const referenciaValida = (valor) =>
  typeof valor === "string" && /^MALF-[a-f0-9]{32}$/.test(valor);
const rotulo = (valor) =>
  typeof valor === "string" && /^[a-z0-9_]{1,80}$/.test(valor) ? valor : null;

function criarServicoPagamentos(banco, pedidos, ambiente, transporte, emails = criarServicoEmails(banco, ambiente)) {
  const config = ambiente.pagamento || {};
  const escopo = {
    ambiente: config.ambiente || (ambiente.nome === "teste" ? "teste" : "sandbox"),
    conta: config.conta,
  };
  const contexto = { ...escopo, pix: Boolean(config.pix), parcelas: config.parcelas || 1 };
  const mesmoEscopo = (atual) =>
    atual ? atual.ambiente === escopo.ambiente && atual.conta === escopo.conta : !config.comercial;
  const filtroAtual = { contextoProvedor: { [Op.contains]: escopo } };
  const filtroEscopo = config.comercial ? filtroAtual : {
    [Op.or]: [filtroAtual, { contextoProvedor: { [Op.is]: null } }],
  };
  const habilitado = Boolean(
    config.habilitado &&
    (ambiente.nome === "teste"
      ? transporte
      : ambiente.nome === "desenvolvimento" &&
        !transporte &&
        (config.comercial || /^TEST-[A-Za-z0-9_-]+$/.test(config.token || ""))) &&
    idNumerico(config.conta),
  );
  const mercadoPago = criarMercadoPago(config, habilitado && transporte);
  const {
    Pedido,
    ItemPedido,
    ReservaEstoque,
    VariacaoProduto,
    Cupom,
    Pagamento,
    EventoPagamento,
    RegistroAuditoria,
    Usuario,
  } = banco.models;

  const notificacoes = criarServicoNotificacoes(
    EventoPagamento,
    buscarAviso,
    aplicar,
    escopo.ambiente + ":" + escopo.conta,
    !config.comercial,
  );
  const preferencias = criarServicoPreferencias({
    banco,
    pedidos,
    ambiente,
    mercadoPago,
    itensDoPedido,
    auditar,
    contexto,
  });

  function exigirDisponibilidade() {
    if (!habilitado) throw indisponivel();
  }

  function formas() {
    if (!habilitado) return [];
    const metodos = [
      {
        id: "credito",
        rotulo: "Cartão de crédito",
        maximoParcelas: config.parcelas || 1,
      },
    ];
    if (config.pix)
      metodos.push({ id: "pix", rotulo: "PIX", maximoParcelas: 1 });
    return metodos;
  }

  function situacaoCliente(pedido, pagamento, reservas, totalItens) {
    const podeIniciar =
      (!pagamento.provedor || mesmoEscopo(pagamento.contextoProvedor)) &&
      pedido.situacao === "aguardando-pagamento" &&
      !pagamento.aprovadoEm &&
      ESTADOS_COM_REPETICAO.includes(pagamento.situacao) &&
      !pagamento.divergencia &&
      !(pagamento.situacao === "pendente" && pagamento.pagamentoExterno) &&
      reservasValidas(reservas, totalItens);
    return {
      situacao: pagamento.situacao,
      forma: pagamento.forma,
      disponivel: habilitado,
      podeIniciar: Boolean(habilitado && podeIniciar),
      totalCentavos: pedido.totalCentavos,
      podeReconciliar:
        habilitado && pagamento.provedor === PROVEDOR && mesmoEscopo(pagamento.contextoProvedor),
      provedor: habilitado || pagamento.provedor ? PROVEDOR : null,
      ...(pagamento.provedor === PROVEDOR &&
      !enderecoDaPreferencia(
        pagamento.enderecoPagamento,
        pagamento.preferenciaId,
        config.comercial,
      )
        ? { preferenciaEmConferencia: true }
        : {}),
      ...(pagamento.divergencia === "preferencias-duplicadas"
        ? { preferenciaEmAnalise: true }
        : {}),
      ...(pedido.situacao === "excecao-financeira" ||
      (pagamento.divergencia && pagamento.divergencia !== "preferencias-duplicadas")
        ? { emRevisaoFinanceira: true }
        : {}),
    };
  }

  function itensDoPedido(pedidoId, transaction) {
    return ItemPedido.findAll({
      where: { pedidoId },
      transaction,
      order: [["id", "ASC"]],
    });
  }

  function reservasDosItens(itens, transaction, bloquear = false) {
    return ReservaEstoque.findAll({
      where: { itemPedidoId: itens.map(({ id }) => id) },
      order: [["id", "ASC"]],
      transaction,
      ...(bloquear ? { lock: transaction.LOCK.UPDATE } : {}),
    });
  }

  function reservasValidas(reservas, totalItens = reservas.length) {
    return (
      reservas.length > 0 &&
      reservas.length === totalItens &&
      reservas.every(
        (reserva) =>
          reserva.situacao === "ativa" && reserva.expiraEm > new Date(),
      )
    );
  }

  async function consultar(id, usuarioId) {
    const pedido = await Pedido.findOne({
      where: { id, usuarioId },
      include: ["pagamento", { association: "itens", include: ["reserva"] }],
    });
    const pagamento = pedido?.pagamento;
    if (!pagamento) throw faltouPedido();
    if (!habilitado && !pagamento.provedor)
      return {
        situacao: pagamento.situacao,
        forma: pagamento.forma,
        disponivel: false,
      };
    const reservas = pedido.itens.map(({ reserva }) => reserva).filter(Boolean);
    return situacaoCliente(pedido, pagamento, reservas, pedido.itens.length);
  }

  function auditar(pedido, acao, detalhes, transaction, usuarioId = null) {
    return RegistroAuditoria.create(
      {
        usuarioId,
        acao,
        detalhes,
        tipoRecurso: "pedido",
        recursoId: String(pedido.id),
      },
      { transaction },
    );
  }

  async function iniciar(id, usuarioId) {
    exigirDisponibilidade();
    await mercadoPago.verificarConta();
    const inicial = await banco.transaction(async (transaction) => {
      const { pedido, pagamento } = await pedidos.reservarAlteracao(
        id,
        usuarioId,
        transaction,
      );
      if (!pagamento) throw faltouPedido();
      const itens = await itensDoPedido(id, transaction);
      const reservas = await reservasDosItens(itens, transaction);
      if (
        !situacaoCliente(pedido, pagamento, reservas, itens.length).podeIniciar
      ) {
        throw conflito(
          "pagamento-nao-permitido",
          "Este pedido não está disponível para pagamento.",
        );
      }
      const criar = !pagamento.provedor;
      if (criar) {
        if (pagamento.valorCentavos !== pedido.totalCentavos)
          throw conflito("valor-pagamento-invalido", "O valor do pagamento diverge do pedido.");
        const expira = Math.min(
          ...reservas.map(({ expiraEm }) => expiraEm.getTime()),
        );
        await pagamento.update(
          {
            provedor: PROVEDOR,
            contextoProvedor: contexto,
            referenciaExterna: "MALF-" + randomBytes(16).toString("hex"),
            preferenciaExpiraEm: new Date(expira),
          },
          { transaction },
        );
        await auditar(
          pedido,
          "preferencia-iniciada",
          {},
          transaction,
          usuarioId,
        );
      } else if (
        pagamento.provedor !== PROVEDOR ||
        !pagamento.preferenciaExpiraEm
      ) {
        throw conflito(
          "pagamento-nao-permitido",
          "Este pedido possui um pagamento em andamento.",
        );
      }
      return {
        pedido,
        pagamento,
        criar,
        dados: criar && preferencias.dados(pedido, pagamento, itens),
      };
    });
    const { pedido, pagamento, criar, dados } = inicial;
    if (criar) await preferencias.criar(id, dados, usuarioId);
    else if (!(await preferencias.recuperar(pedido, pagamento))) {
      throw conflito(
        "preferencia-em-reconciliacao",
        "A sessão de pagamento está sendo conferida. Tente novamente em instantes.",
      );
    }
    // Releitura depois da API externa, pois o pedido pode ter mudado enquanto a preferência era criada.
    return banco.transaction(async (transaction) => {
      const estado = await pedidos.reservarAlteracao(
        id,
        usuarioId,
        transaction,
      );
      const itens = await itensDoPedido(id, transaction);
      const reservas = await reservasDosItens(itens, transaction);
      const atual = situacaoCliente(estado.pedido, estado.pagamento, reservas);
      if (
        !atual.podeIniciar ||
        !reservasValidas(reservas, itens.length) ||
        estado.pagamento.preferenciaExpiraEm <= new Date()
      ) {
        throw conflito(
          "pagamento-nao-permitido",
          "Este pedido não está disponível para pagamento.",
        );
      }
      const endereco = enderecoDaPreferencia(
        estado.pagamento.enderecoPagamento,
        estado.pagamento.preferenciaId,
        config.comercial,
      );
      if (!endereco) throw indisponivel();
      return { ...atual, endereco };
    });
  }

  async function buscarDados(id, referenciaEsperada, aceitarAusente = false) {
    const consultadoEm = new Date();
    const remota = await mercadoPago.consultarPagamento(id);
    if (!(remota === null && aceitarAusente) &&
      (!remota || typeof remota !== "object" || Array.isArray(remota)))
      throw indisponivel();
    const referencia = referenciaEsperada || remota?.external_reference;
    if (!referenciaValida(referencia)) return null;
    const pagamento = await Pagamento.findOne({
      where: { ...filtroEscopo, provedor: PROVEDOR, referenciaExterna: referencia },
      include: ["pedido"],
    });
    if (!pagamento) return null;
    if (remota === null)
      return {
        pedidoId: pagamento.pedidoId, referencia, id, consultadoEm,
        divergencia: "pagamento-nao-localizado",
      };

    const { pix, parcelas: maximoParcelas } = pagamento.contextoProvedor || contexto;
    const motivo = rotulo(remota.status_detail);
    const { valor, reembolsado, situacao } = estadoFinanceiro(remota, motivo);
    const tipo = remota.payment_type_id;
    const forma =
      tipo === "bank_transfer" && remota.payment_method_id === "pix"
        ? "pix"
        : typeof tipo === "string" && { credit_card: "credito", ticket: "boleto" }[tipo];
    const parcelas = forma === "credito" ? remota.installments : 1;
    const atualizado = data(remota.date_last_updated);
    const aprovado = data(remota.date_approved);

    let divergencia = null;
    if (idNumerico(remota.id) !== id) divergencia = "identificador-divergente";
    else if (idNumerico(remota.collector_id) !== config.conta)
      divergencia = "conta-divergente";
    else if (remota.live_mode !== (escopo.ambiente === "producao")) divergencia = "ambiente-divergente";
    else if (remota.external_reference !== referencia)
      divergencia = "referencia-divergente";
    else if (remota.currency_id !== "BRL") divergencia = "moeda-divergente";
    else if (
      valor !== pagamento.valorCentavos ||
      valor !== pagamento.pedido.totalCentavos ||
      valor <= 0 ||
      reembolsado === null ||
      reembolsado > valor ||
      (situacao === "estornado" && reembolsado !== valor)
    )
      divergencia = "valor-divergente";
    else if (
      !(forma === "credito" || (forma === "pix" && pix)) ||
      !Number.isInteger(parcelas) ||
      parcelas < 1 ||
      parcelas > maximoParcelas
    )
      divergencia = "modalidade-divergente";
    else if (!situacao || !atualizado || (situacao === "aprovado" && !aprovado))
      divergencia = "estado-invalido";

    let preferencia = pagamento.preferenciaId;
    if (!divergencia) {
      const ordemId = idNumerico(remota.order?.id);
      const ordem = ordemId && (await mercadoPago.consultarOrdem(ordemId));
      if (
        !Array.isArray(ordem?.payments) ||
        !ordem.payments.some((item) => idNumerico(item?.id) === id)
      )
        throw indisponivel();
      if (
        idNumerico(ordem.id) !== ordemId ||
        ordem.external_reference !== referencia ||
        idNumerico(ordem.collector?.id) !== config.conta ||
        !idPreferencia(ordem.preference_id)
      ) {
        divergencia = "tentativa-divergente";
      } else {
        preferencia =
          preferencia ||
          (await preferencias.recuperar(
            pagamento.pedido,
            pagamento,
            ordem.preference_id,
          ));
        if (preferencia !== ordem.preference_id)
          divergencia = "tentativa-divergente";
      }
    }
    return {
      pedidoId: pagamento.pedidoId,
      referencia,
      id,
      atualizado,
      aprovado,
      situacao,
      forma,
      parcelas,
      preferencia,
      divergencia,
      motivo,
      valor,
      reembolsado,
      consultadoEm,
      moeda: typeof remota.currency_id === "string" ? rotulo(remota.currency_id.toLowerCase()) : null,
      composicao: composicaoFinanceira(remota),
    };
  }

  async function confirmarReserva(pedido, pagamento, dados, transaction) {
    if (
      pedido.situacao !== "aguardando-pagamento" ||
      dados.aprovado > pagamento.preferenciaExpiraEm ||
      pagamento.divergencia
    )
      return false;
    const opcoes = { transaction };
    const itens = await itensDoPedido(pedido.id, transaction);
    const reservas = await reservasDosItens(itens, transaction);
    if (!reservasValidas(reservas, itens.length)) return false;
    const referencias = await VariacaoProduto.findAll({
      where: { id: reservas.map(({ variacaoId }) => variacaoId) },
      attributes: ["id", "produtoId"],
      transaction,
    });
    const estoque = await bloquearEstoque(banco, referencias, transaction);
    const bloqueadas = await reservasDosItens(itens, transaction, true);
    const cupom =
      pedido.cupomId &&
      (await Cupom.findByPk(pedido.cupomId, {
        ...opcoes,
        lock: transaction.LOCK.UPDATE,
      }));
    if (!reservasValidas(bloqueadas, itens.length)) return false;
    const quantidades = new Map();
    for (const { variacaoId, quantidade } of bloqueadas) {
      const id = String(variacaoId);
      quantidades.set(id, (quantidades.get(id) || 0) - quantidade);
    }
    if (estoque.variacoes.length !== quantidades.size) throw indisponivel();
    await movimentarReservado(estoque, quantidades, transaction, true);
    await ReservaEstoque.update(
      { situacao: "confirmada", finalizadaEm: new Date() },
      { ...opcoes, where: { id: bloqueadas.map(({ id }) => id) } },
    );
    if (cupom) {
      await cupom.increment("usos", opcoes);
      await pagamento.update({ cupomConsolidadoEm: new Date() }, opcoes);
    }
    await pedido.update(
      {
        situacao: "pago",
        formaPagamento: dados.forma,
        parcelas: dados.parcelas,
      },
      opcoes,
    );
    await emails.pedido(TIPOS_EMAIL.PAGAMENTO, pedido, transaction);
    return true;
  }

  async function bloquearExpedicao(estado, transaction) {
    const { pedido, envio } = estado;
    if (["enviado", "entregue"].includes(pedido.situacao)) return;
    const opcoes = { transaction };
    if (envio?.situacao === "pendente") {
      await envio.update({ situacao: "cancelado" }, opcoes);
      await pedidos.registrarBloqueio(envio, transaction);
    }
    await pedido.update({ situacao: "excecao-financeira" }, opcoes);
  }

  function ultimoEvento(pagamentoId, id, transaction, tipos = "confirmacao") {
    return EventoPagamento.findOne({
      where: {
        pagamentoId,
        tipo: tipos,
        dados: { [Op.contains]: { id } },
      },
      transaction,
      order: [["id", "DESC"]],
    });
  }

  function divergenciaEmAberto(pagamento, eventos, ignorarId) {
    if (pagamento.divergencia === "preferencias-duplicadas")
      return pagamento.divergencia;
    const abertos = eventos.filter(({ dados }) => dados.id !== ignorarId && dados.divergencia);
    const encontrado = abertos.find(({ dados }) => dados.divergencia === pagamento.divergencia);
    return encontrado?.dados.divergencia || abertos[0]?.dados.divergencia || null;
  }

  async function aplicar(dados, origem = "mercado-pago") {
    const {
      id,
      referencia,
      situacao,
      atualizado,
      aprovado,
      forma,
      parcelas,
      motivo,
      valor,
      reembolsado: reembolsoInformado,
    } = dados;
    const impressao = chave(
      id,
      referencia,
      atualizado,
      aprovado,
      situacao,
      motivo,
      dados.divergencia,
      dados.preferencia,
      valor,
      reembolsoInformado,
      forma,
      parcelas,
      dados.moeda,
      dados.composicao,
    );
    return banco.transaction(async (transaction) => {
      if (!dados.divergencia)
        await banco.query("SELECT pg_advisory_xact_lock(hashtext('malf:pagamento:' || $id))", {
          bind: { id }, transaction,
        });
      const estado = await pedidos.reservarAlteracao(
        dados.pedidoId,
        null,
        transaction,
      );
      const { pedido, pagamento } = estado;
      const opcoes = { transaction };
      if (pagamento.referenciaExterna !== referencia || !mesmoEscopo(pagamento.contextoProvedor))
        return false;
      const recente = await ultimoEvento(pagamento.id, id, transaction, ["confirmacao", "divergencia"]);
      if (recente?.dados.impressao === impressao) return false;
      const eventoExterno = "estado:v2:" + chave(impressao, recente?.id);
      const repetido = await EventoPagamento.findOne({
        ...opcoes,
        where: { provedor: PROVEDOR, eventoExterno },
      });
      if (repetido) return false;
      const ultimo = recente?.tipo === "confirmacao"
        ? recente : await ultimoEvento(pagamento.id, id, transaction);
      const preservarReembolso =
        situacao === "contestado" &&
        ultimo?.dados.reembolsado > reembolsoInformado;
      const reembolsado = preservarReembolso
        ? ultimo.dados.reembolsado
        : reembolsoInformado;
      const recebeu = ESTADOS_COM_RECEBIMENTO.includes(situacao);
      const mesmo = pagamento.pagamentoExterno === id;
      const atual = mesmo && pagamento.situacao;
      const confirmadoAntes =
        pagamento.aprovadoEm ||
        ESTADOS_COM_RECEBIMENTO.includes(pagamento.situacao);
      let divergencia = dados.divergencia;
      let tipo = "confirmacao";
      if (!divergencia && pagamento.preferenciaId !== dados.preferencia)
        divergencia = "tentativa-divergente";
      if (!divergencia && !mesmo && await Pagamento.findOne({
        ...opcoes, attributes: ["id"], where: { pagamentoExterno: id },
      })) divergencia = "cobranca-vinculada-a-outro-pedido";
      const estadoAnterior = data(recente?.dados.atualizado) || data(ultimo?.dados.atualizado);
      const consultaAnterior = data(recente?.dados.consultadoEm);
      const desatualizado =
        (atualizado && estadoAnterior > atualizado) ||
        ((!atualizado || !estadoAnterior || estadoAnterior.getTime() === atualizado.getTime()) &&
          consultaAnterior > dados.consultadoEm);
      if (desatualizado) {
        tipo = "ignorado";
      } else if (divergencia) {
        tipo = "divergencia";
      } else if (
        foraDeOrdem(ultimo?.dados, { situacao, atualizado, reembolsado })
      ) {
        tipo = "ignorado";
      } else {
        if (pagamento.divergencia && recente?.tipo === "divergencia") {
          const eventos = await ultimosEventos(banco, pagamento.id, transaction);
          const restante = divergenciaEmAberto(pagamento, eventos, id);
          await pagamento.update({ divergencia: restante }, opcoes);
        }
        if (confirmadoAntes && !mesmo) {
          if (["aprovado", "estorno-parcial", "contestado"].includes(situacao)) {
            divergencia = "pagamento-duplicado";
            await bloquearExpedicao(estado, transaction);
          }
        } else if (
          recebeu ||
          (pedido.situacao === "aguardando-pagamento" &&
            (mesmo ||
              !pagamento.pagamentoExterno ||
              !["pendente", "em-analise"].includes(pagamento.situacao)))
        ) {
          if (recebeu && !confirmadoAntes) {
            const confirmado =
              situacao === "aprovado" &&
              (await confirmarReserva(pedido, pagamento, dados, transaction));
            if (!confirmado) {
              if (situacao === "aprovado")
                divergencia = pagamento.divergencia
                  ? "aprovacao-com-divergencia"
                  : "aprovacao-sem-reserva";
              else divergencia = "reversao-sem-confirmacao";
              // Libera eventual reserva ainda ativa antes de tirar o pedido da rotina de expiração.
              await pedidos.liberar(estado, "cancelado", new Date(), transaction);
              await bloquearExpedicao(estado, transaction);
            }
          } else if (
            recebeu &&
            mesmo &&
            situacao !== "aprovado" &&
            atual !== situacao
          ) {
            await bloquearExpedicao(estado, transaction);
          }
          if (preservarReembolso && !divergencia)
            divergencia = "reembolso-divergente";
          if (!divergencia && mesmo && situacao !== "estornado" &&
            ["aprovacao-sem-reserva", "aprovacao-com-divergencia", "reversao-sem-confirmacao"].includes(ultimo?.dados.divergencia))
            divergencia = ultimo.dados.divergencia;
          await pagamento.update(
            {
              pagamentoExterno: id,
              situacao,
              forma,
              parcelas,
              motivo,
              atualizadoNoProvedorEm: atualizado,
              aprovadoEm: recebeu ? pagamento.aprovadoEm || aprovado : null,
              composicaoProvedor: { ...dados.composicao, reembolsadoCentavos: reembolsado },
            },
            opcoes,
          );
        }
      }
      const resumo = {
        id,
        situacao,
        motivo,
        valor,
        reembolsado,
        divergencia,
        atualizado,
        aprovado,
        consultadoEm: dados.consultadoEm,
        moeda: dados.moeda,
        composicao: dados.composicao,
        impressao,
        origem,
      };
      await EventoPagamento.create(
        {
          pagamentoId: pagamento.id,
          provedor: PROVEDOR,
          eventoExterno,
          tipo,
          dados: resumo,
          aplicadoEm: new Date(),
        },
        opcoes,
      );
      if (tipo !== "ignorado" && (divergencia || pagamento.divergencia)) {
        const eventos = await ultimosEventos(banco, pagamento.id, transaction);
        await pagamento.update({ divergencia: divergenciaEmAberto(pagamento, eventos) }, opcoes);
      }
      await auditar(pedido, "pagamento-" + tipo, {
        ...resumo,
        anterior: ultimo ? {
          situacao: ultimo.dados.situacao,
          valor: ultimo.dados.valor,
          reembolsado: ultimo.dados.reembolsado,
          composicao: ultimo.dados.composicao,
        } : null,
      }, transaction);
      return true;
    });
  }

  async function buscarAviso({ recurso, id, referencia }) {
    if (recurso === "payment") {
      const dados = await buscarDados(id, referencia);
      return dados ? [dados] : [];
    }
    const ordem = await mercadoPago.consultarOrdem(id);
    if (!ordem) throw indisponivel();
    if (
      idNumerico(ordem.id) !== id ||
      idNumerico(ordem.collector?.id) !== config.conta ||
      !referenciaValida(ordem.external_reference) ||
      (referencia && ordem.external_reference !== referencia)
    )
      return [];
    if (!Array.isArray(ordem.payments) || ordem.payments.length > LOTE)
      throw indisponivel();
    const pagamentos = [];
    for (const item of ordem.payments) {
      const pagamentoId = idNumerico(item?.id);
      if (!pagamentoId) throw indisponivel();
      const dados = await buscarDados(pagamentoId, ordem.external_reference);
      if (dados) pagamentos.push(dados);
    }
    return pagamentos;
  }

  async function notificar(aviso) {
    exigirDisponibilidade();
    await notificacoes.receber(aviso);
  }

  async function reconciliarPagamento(pagamento, usuarioId = null) {
    const inicio = new Date();
    const encontrados = new Set();
    if (
      !enderecoDaPreferencia(
        pagamento.enderecoPagamento,
        pagamento.preferenciaId,
        config.comercial,
      )
    ) {
      await preferencias.recuperar(pagamento.pedido, pagamento);
    }
    for (let pagina = 0; pagina < 5; pagina++) {
      const offset = pagina * LOTE;
      const busca = await mercadoPago.buscarPagamentos(
        pagamento.referenciaExterna,
        LOTE,
        offset,
      );
      const total = busca?.paging?.total;
      if (
        !Array.isArray(busca?.results) ||
        !Number.isSafeInteger(total) ||
        total < 0 ||
        busca.results.length !== Math.min(LOTE, Math.max(0, total - offset))
      )
        throw indisponivel();
      for (const item of busca.results) {
        const id = idNumerico(item?.id);
        if (!id) throw indisponivel();
        if (encontrados.has(id)) throw indisponivel();
        encontrados.add(id);
        const dados = await buscarDados(id, pagamento.referenciaExterna);
        if (dados) await aplicar(dados, "conciliacao");
      }
      if (offset + LOTE >= total) {
        const conhecidos = await ultimosEventos(banco, pagamento.id, undefined, true);
        const ids = new Set(conhecidos.map(({ dados }) => dados.id));
        if (pagamento.pagamentoExterno) ids.add(pagamento.pagamentoExterno);
        for (const id of ids) {
          if (encontrados.has(id)) continue;
          const dados = await buscarDados(id, pagamento.referenciaExterna, true);
          if (dados) await aplicar(dados, "conciliacao");
        }
        return banco.transaction(async (transaction) => {
          const { pedido, pagamento: atual } = await pedidos.reservarAlteracao(
            pagamento.pedidoId, null, transaction,
          );
          if (atual.referenciaExterna !== pagamento.referenciaExterna || !mesmoEscopo(atual.contextoProvedor))
            throw indisponivel();
          if (!atual.conciliadoEm || atual.conciliadoEm < inicio)
            await atual.update({ conciliadoEm: inicio }, { transaction });
          if (usuarioId)
            await auditar(pedido, "conciliacao-solicitada", {
              conciliadoEm: atual.conciliadoEm, divergencia: atual.divergencia,
            }, transaction, usuarioId);
          return { conciliadoEm: atual.conciliadoEm };
        });
      }
    }
    throw indisponivel();
  }

  async function reconciliarPedido(id, usuarioId) {
    const pedido = await Pedido.findOne({
      where: { id, usuarioId },
      include: ["pagamento"],
    });
    if (!pedido?.pagamento) throw faltouPedido();
    if (pedido.pagamento.provedor === PROVEDOR) {
      exigirDisponibilidade();
      if (!mesmoEscopo(pedido.pagamento.contextoProvedor)) throw indisponivel();
      pedido.pagamento.pedido = pedido;
      await reconciliarPagamento(pedido.pagamento, usuarioId);
    }
    return consultar(id, usuarioId);
  }

  async function emLotes(Modelo, filtro, processar, registrarErro, contador, resultado) {
    let cursor = "0";
    for (;;) {
      const registros = await Modelo.findAll({
        ...filtro,
        where: { ...filtro.where, id: { [Op.gt]: cursor } },
        order: [["id", "ASC"]],
        limit: LOTE,
      });
      if (!registros.length) return;
      for (const registro of registros) {
        try {
          await processar(registro);
          resultado[contador]++;
        } catch (erro) {
          resultado.erros++;
          registrarErro(contador, String(registro.id), erro.codigo || "falha-processamento");
        }
      }
      cursor = registros[registros.length - 1].id;
    }
  }

  async function processarAvisos(registrarErro = () => {}) {
    exigirDisponibilidade();
    const resultado = { avisos: 0, erros: 0 };
    await emLotes(
      EventoPagamento,
      { where: notificacoes.filtro() },
      notificacoes.processar,
      registrarErro,
      "avisos",
      resultado,
    );
    return resultado;
  }

  async function reconciliar(registrarErro = () => {}) {
    const resultado = { consultados: 0, ...(await processarAvisos(registrarErro)) };
    await emLotes(
      Pagamento,
      {
        where: {
          provedor: PROVEDOR,
          [Op.and]: [filtroEscopo],
          [Op.or]: [
            {
              criadoEm: {
                [Op.gte]: new Date(Date.now() - PERIODO_CONFERENCIA),
              },
            },
            { situacao: ["pendente", "em-analise", "contestado"] },
            { divergencia: { [Op.ne]: null } },
          ],
        },
        include: ["pedido"],
      },
      (pagamento) => reconciliarPagamento(pagamento),
      registrarErro,
      "consultados",
      resultado,
    );
    return resultado;
  }

  const podeSolicitarEstorno = (usuario) =>
    usuario.perfil === "administrador" &&
    (config.responsaveisEstorno || []).includes(String(usuario.id));

  async function exigirResponsavel(usuario, transaction) {
    const ator = await Usuario.findByPk(usuario.id, {
      transaction,
      lock: transaction.LOCK.NO_KEY_UPDATE,
    });
    if (
      !ator?.ativo ||
      ator.versaoSessao !== usuario.versaoSessao ||
      !podeSolicitarEstorno(ator)
    ) {
      throw new ErroAplicacao(
        403,
        "permissao-insuficiente",
        "Acesso financeiro necessário.",
      );
    }
  }

  async function reconciliarAdministrativamente(id, usuario) {
    await banco.transaction((transaction) => exigirResponsavel(usuario, transaction));
    exigirDisponibilidade();
    const pagamento = await Pagamento.findOne({
      where: { ...filtroEscopo, pedidoId: id, provedor: PROVEDOR },
      include: ["pedido"],
    });
    if (!pagamento) throw faltouPedido();
    return reconciliarPagamento(pagamento, usuario.id);
  }

  async function solicitarEstorno(id, usuario, externo) {
    return banco.transaction(async (transaction) => {
      await exigirResponsavel(usuario, transaction);
      const { pedido, pagamento } = await pedidos.reservarAlteracao(id, null, transaction);
      if (!pagamento || pagamento.provedor !== PROVEDOR || !mesmoEscopo(pagamento.contextoProvedor))
        throw conflito("estorno-nao-permitido", "Este pagamento não está disponível para solicitação de estorno.");
      const where = { provedor: PROVEDOR, eventoExterno: "solicitacao-estorno:" + externo };
      const existente = await EventoPagamento.findOne({ where, transaction });
      if (existente && String(existente.pagamentoId) === String(pagamento.id))
        return { solicitadoEm: existente.criadoEm, pagamentoExterno: externo };
      if (await estornoPosVendaPendente(banco, pagamento.id, externo, transaction))
        throw conflito("estorno-pendente", "Conclua o estorno em andamento para registrar outro reembolso neste pagamento.");
      const ultimo = await ultimoEvento(pagamento.id, externo, transaction, ["confirmacao", "divergencia"]);
      if (
        existente || ultimo?.tipo !== "confirmacao" ||
        !["aprovado", "estorno-parcial"].includes(ultimo.dados.situacao)
      ) {
        throw conflito(
          "estorno-nao-permitido",
          "Este pagamento não está disponível para solicitação de estorno.",
        );
      }
      const [registro, criado] = await EventoPagamento.findOrCreate({
        where,
        defaults: {
          pagamentoId: pagamento.id,
          tipo: "solicitacao-estorno",
          dados: {
            id: externo, usuarioId: String(usuario.id),
            reembolsado: ultimo.dados.reembolsado,
            valor: ultimo.dados.valor - ultimo.dados.reembolsado,
          },
          aplicadoEm: new Date(),
        },
        transaction,
      });
      if (criado)
        await auditar(
          pedido,
          "estorno-solicitado",
          registro.dados,
          transaction,
          usuario.id,
        );
      return { solicitadoEm: registro.criadoEm, pagamentoExterno: externo };
    });
  }

  return {
    formas,
    consultar,
    iniciar,
    notificar,
    reconciliarPedido,
    reconciliarAdministrativamente,
    listarFinanceiro: (filtros) => listarFinanceiro(banco, filtroEscopo, filtros),
    reconciliar,
    processarAvisos,
    solicitarEstorno,
    podeSolicitarEstorno,
    exigirResponsavelEstorno: exigirResponsavel,
    ...criarEstornosPosVenda({
      banco, mercadoPago, mesmoEscopo, exigirResponsavel, exigirDisponibilidade, buscarDados, aplicar, auditar,
    }),
  };
}

module.exports = {
  criarServicoPagamentos,
  itensPreferencia,
  RETORNOS,
  WEBHOOK,
};
