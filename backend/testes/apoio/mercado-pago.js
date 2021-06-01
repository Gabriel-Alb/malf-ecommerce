const { randomBytes, createHmac } = require("crypto");
const {
  WEBHOOK,
  criarServicoPagamentos,
} = require("../../src/servicos/pagamentos");
const criarServicoPedidos = require("../../src/servicos/pedidos");

const CONTA = "321654987";
const SEGREDO = "configuracao-exclusiva-de-testes-financeiros";
const novoId = () => String(BigInt("0x" + randomBytes(7).toString("hex")) + 1n);

function fornecedorControlado() {
  const preferencias = new Map();
  const pagamentos = new Map();
  const ordens = new Map();
  const reembolsos = new Map();
  const criacoes = [];
  const controle = {
    preferencias,
    pagamentos,
    ordens,
    reembolsos,
    criacoes,
    aposCriar: null,
    aoConsultar: null,
  };

  controle.transporte = async (url, { metodo, corpo }) => {
    if (url.origin !== "https://api.mercadopago.com")
      throw new Error("Origem inesperada");
    const caminho = url.pathname;
    const ref = url.searchParams.get("external_reference");
    if (metodo === "POST" && caminho === "/checkout/preferences") {
      if (controle.antesCriar) await controle.antesCriar();
      const id = CONTA + "-" + novoId();
      const preferencia = {
        ...corpo,
        id,
        collector_id: Number(CONTA),
        sandbox_init_point:
          "https://sandbox.mercadopago.com.br/checkout/v1/redirect?pref_id=" +
          id,
      };
      criacoes.push(corpo);
      preferencias.set(id, preferencia);
      if (controle.aposCriar) await controle.aposCriar(preferencia);
      return preferencia;
    }
    if (metodo !== "GET") throw new Error("Método externo inesperado");
    if (caminho === "/checkout/preferences/search") {
      const elements = [...preferencias.values()].filter(
        (item) => item.external_reference === ref,
      );
      return { elements, total: elements.length };
    }
    if (caminho === "/v1/payments/search") {
      const results = [...pagamentos.values()].filter(
        (item) => item.external_reference === ref,
      );
      const offset = Number(url.searchParams.get("offset"));
      return {
        results: results.slice(
          offset,
          offset + Number(url.searchParams.get("limit")),
        ),
        paging: { total: results.length },
      };
    }
    const id = caminho.split("/").pop();
    if (caminho.startsWith("/checkout/preferences/"))
      return preferencias.get(id) || null;
    if (caminho.startsWith("/merchant_orders/")) return ordens.get(id) || null;
    const reembolso = /^\/v1\/payments\/([^/]+)\/refunds\/([^/]+)$/.exec(caminho);
    if (reembolso) return reembolsos.get(reembolso[1] + ":" + reembolso[2]) || null;
    if (caminho.startsWith("/v1/payments/")) {
      const resultado = pagamentos.get(id);
      if (controle.aoConsultar) await controle.aoConsultar(id);
      return resultado || null;
    }
    throw new Error("Rota externa inesperada");
  };

  controle.registrar = (preferencia, status, atributos) => {
    const id = novoId();
    const ordemId = novoId();
    const agora = new Date().toISOString();
    const pagamento = {
      id,
      collector_id: CONTA,
      currency_id: "BRL",
      live_mode: false,
      external_reference: preferencia.external_reference,
      transaction_amount:
        preferencia.items.reduce(
          (total, item) =>
            total + Math.round(item.unit_price * 100) * item.quantity,
          0,
        ) / 100,
      date_approved: status === "approved" ? agora : null,
      date_last_updated: agora,
      status,
      status_detail:
        status === "rejected" ? "cc_rejected_other_reason" : "accredited",
      payment_type_id: "credit_card",
      payment_method_id: "visa",
      installments: 1,
      order: { id: ordemId, type: "mercadopago" },
      ...atributos,
    };
    pagamentos.set(id, pagamento);
    ordens.set(ordemId, {
      id: ordemId,
      collector: { id: CONTA },
      external_reference: preferencia.external_reference,
      preference_id: preferencia.id,
      payments: [{ id }],
    });
    return pagamento;
  };
  controle.atualizar = (pagamento, status, atributos) =>
    pagamentos.set(pagamento.id, {
      ...pagamento,
      status,
      date_last_updated: new Date(
        Date.parse(pagamento.date_last_updated) + 1000,
      ).toISOString(),
      ...atributos,
    });
  return controle;
}

function prepararPagamentos(configuracao = {}, provedores = {}) {
  const { prepararCheckout } = require("./checkout");
  const mp = fornecedorControlado();
  const loja = prepararCheckout({
    configuracao: {
      PAGAMENTO_HABILITADO: "true",
      MERCADO_PAGO_IDENTIFICADOR_CONTA: CONTA,
      MERCADO_PAGO_SEGREDO_WEBHOOK: SEGREDO,
      MERCADO_PAGO_MAXIMO_PARCELAS: "3",
      MERCADO_PAGO_PIX: "true",
      ...configuracao,
    },
    provedores: { transporteMercadoPago: mp.transporte, ...provedores },
  });
  beforeEach(() => {
    mp.antesCriar = null;
    mp.aposCriar = null;
    mp.aoConsultar = null;
  });
  loja.mp = mp;
  loja.pedido = async (opcoes) => {
    const compra = await loja.compra(opcoes);
    const revisao = await compra.revisarCompra();
    const { body } = await compra.confirmar(revisao.id).expect(201);
    const { pedido } = body;
    const rota = "/pedidos/" + pedido.id + "/pagamento";
    const iniciar = (corpo) => compra.navegador.enviar("post", rota, corpo);
    return {
      compra,
      pedido,
      rota,
      iniciar,
      consultar: () => compra.navegador.get(rota),
      reconciliar: () =>
        compra.navegador.enviar("post", rota + "/reconciliacao"),
      cancelar: () =>
        compra.navegador.enviar(
          "post",
          "/pedidos/" + pedido.id + "/cancelamento",
        ),
      registro: () =>
        loja.modelos.Pagamento.findOne({ where: { pedidoId: pedido.id } }),
      detalhe: () => compra.navegador.get("/pedidos/" + pedido.id),
      async abrir() {
        const { body } = await iniciar().expect(200);
        return mp.preferencias.get(
          new URL(body.endereco).searchParams.get("pref_id"),
        );
      },
    };
  };
  loja.expirarReserva = async (pedidoId) => {
    const itens = await loja.modelos.ItemPedido.findAll({
      where: { pedidoId },
    });
    await loja.modelos.ReservaEstoque.update(
      {
        expiraEm: new Date(Date.now() - 1000),
        criadoEm: new Date(Date.now() - 5000),
      },
      { where: { itemPedidoId: itens.map(({ id }) => id) } },
    );
  };
  loja.pedidos = () => criarServicoPedidos(loja.banco);
  loja.pagamentos = () =>
    criarServicoPagamentos(
      loja.banco,
      loja.pedidos(),
      loja.ambiente,
      mp.transporte,
    );
  return loja;
}

function avisoIpn(app, id, tipo = "payment") {
  return require("supertest")(app)
    .post("/api/v1" + WEBHOOK)
    .query({ id, topic: tipo });
}

function avisoAssinado(app, id, opcoes = {}) {
  const tempo = opcoes.tempo || String(Date.now());
  const requisicao = "chamada-de-teste";
  const v1 = createHmac("sha256", opcoes.segredo || SEGREDO)
    .update("id:" + id + ";request-id:" + requisicao + ";ts:" + tempo + ";")
    .digest("hex");
  return require("supertest")(app)
    .post("/api/v1" + WEBHOOK)
    .query({ "data.id": id, type: "payment" })
    .set("X-Request-Id", requisicao)
    .set("X-Signature", "ts=" + tempo + ",v1=" + v1)
    .send({
      id: opcoes.evento || novoId(),
      type: "payment",
      action: "payment.updated",
      data: { id: opcoes.corpoId || id },
    });
}

module.exports = {
  prepararPagamentos,
  fornecedorControlado,
  avisoIpn,
  avisoAssinado,
  novoId,
  CONTA,
};
