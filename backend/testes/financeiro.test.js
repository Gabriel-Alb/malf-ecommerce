const { executarIntegracao } = require("./apoio/carrinho");
const { prepararPagamentos, avisoIpn } = require("./apoio/mercado-pago");
const { composicaoFinanceira } = require("../src/servicos/estado-pagamento");

test("converte somente valores informados e taxas válidas a cargo do vendedor", () => {
  expect(composicaoFinanceira({
    transaction_amount: "123.45",
    coupon_amount: 0,
    shipping_amount: "9.99",
    fee_details: [{ fee_payer: "collector", amount: "2.08" },
      { fee_payer: "payer", amount: "3.15" }, { fee_payer: "collector", amount: "0.01" }],
    transaction_details: { net_received_amount: "121.36" },
  })).toEqual({
    brutoCentavos: 12345, descontoCentavos: 0, freteCentavos: 999,
    taxasCentavos: 209, liquidoCentavos: 12136,
  });
  expect(composicaoFinanceira({
    fee_details: [{ fee_payer: "collector", amount: "1.001" }],
    transaction_details: { net_received_amount: "-1" },
  })).toEqual({
    brutoCentavos: null, descontoCentavos: null, freteCentavos: null,
    taxasCentavos: null, liquidoCentavos: null,
  });
  expect(composicaoFinanceira({ fee_details: [{ amount: 5 }] }).taxasCentavos).toBeNull();
});

executarIntegracao("Área financeira administrativa", () => {
  const loja = prepararPagamentos();
  const rota = "/administracao/financeiro";

  async function painel() {
    const administrador = await loja.conta("administrador");
    const navegador = await loja.navegador();
    await navegador.entrar(administrador);
    return { administrador, navegador };
  }

  test("restringe acesso, valida filtros, registra valores informados e audita conferência", async () => {
    const p = await loja.pedido();
    const preferencia = await p.abrir();
    const remoto = loja.mp.registrar(preferencia, "approved", {
      coupon_amount: "1.31", shipping_amount: "0.00",
      fee_details: [{ fee_payer: "collector", amount: "2.05" }],
      transaction_details: { net_received_amount: "41.32" },
    });
    const conciliar = "/administracao" + p.rota + "/reconciliacao";
    await p.compra.navegador.get(rota).expect(403);
    await (await loja.navegador()).get(rota).expect(401);
    const { administrador, navegador } = await painel();
    await navegador.get(rota + "?fim=2021-02-30").expect(422);
    await navegador.get(rota + "?fila=qualquer").expect(422);
    await navegador.enviar("post", conciliar).expect(403);
    loja.ambiente.pagamento.responsaveisEstorno.push(String(administrador.id));
    await navegador.agente.post("/api/v1" + conciliar).expect(403);
    await navegador.enviar("post", conciliar).expect(200);
    const consulta = await navegador.get(rota + "?pagamento=aprovado").expect(200);
    expect(consulta.body.itens).toEqual(expect.arrayContaining([
      expect.objectContaining({ pedidoId: p.pedido.id, pagamentoExterno: remoto.id, estornoPendente: false }),
    ]));
    expect(consulta.body.resumo).toMatchObject({
      taxasCentavos: "205", liquidoCentavos: "4132", comTaxas: 1, comLiquido: 1,
    });
    expect((await navegador.get(rota + "?fim=2021-01-01").expect(200)).body.total).toBe(0);
    const detalhe = (await navegador.get("/administracao/pedidos/" + p.pedido.id).expect(200)).body.financeiro;
    expect(detalhe.composicaoProvedor).toMatchObject({
      descontoCentavos: 131, freteCentavos: 0, brutoCentavos: Math.round(remoto.transaction_amount * 100),
    });
    expect(detalhe.composicaoPedido.totalCentavos).toBe(detalhe.valorCentavos);
    expect(detalhe.eventos).toEqual(expect.arrayContaining([expect.objectContaining({
      tipo: "conciliacao-solicitada", dados: expect.objectContaining({ usuarioId: String(administrador.id) }),
    })]));
    expect((await p.detalhe().expect(200)).body.financeiro).toBeUndefined();
    expect(await loja.modelos.RegistroAuditoria.count({
      where: { recursoId: p.pedido.id, acao: "conciliacao-solicitada", usuarioId: administrador.id },
    })).toBe(1);
  });

  test("identifica ausência, confirma recuperação e registra alteração de taxa sem duplicar eventos", async () => {
    const p = await loja.pedido();
    const remoto = loja.mp.registrar(await p.abrir(), "approved");
    await avisoIpn(loja.app, remoto.id).expect(200);
    const pagamentoId = (await p.registro()).id;
    loja.mp.pagamentos.delete(remoto.id);
    await p.reconciliar().expect(200);
    expect((await p.registro()).divergencia).toBe("pagamento-nao-localizado");
    loja.mp.pagamentos.set(remoto.id, {
      ...remoto, fee_details: [{ amount: "0.91", fee_payer: "collector" }],
    });
    await Promise.all([p.reconciliar().expect(200), avisoIpn(loja.app, remoto.id).expect(200)]);
    const eventos = await loja.modelos.EventoPagamento.findAll({
      where: { pagamentoId, tipo: "confirmacao" },
    });
    expect(eventos).toHaveLength(2);
    expect((await p.registro()).toJSON()).toMatchObject({
      divergencia: null, situacao: "aprovado", composicaoProvedor: { taxasCentavos: 91 },
    });
  });

  test("quarentena uma cobrança já vinculada a outro pedido sem alterar estoque ou titularidade", async () => {
    const p = await loja.pedido();
    const vinculado = loja.mp.registrar(await p.abrir(), "approved");
    await avisoIpn(loja.app, vinculado.id).expect(200);
    const outro = await loja.pedido();
    const preferencia = await outro.abrir();
    const ordem = loja.mp.ordens.get(vinculado.order.id);
    loja.mp.ordens.set(ordem.id, {
      ...ordem, external_reference: preferencia.external_reference, preference_id: preferencia.id,
    });
    loja.mp.atualizar(vinculado, "approved", { external_reference: preferencia.external_reference });
    await avisoIpn(loja.app, vinculado.id).expect(200);
    expect((await outro.registro()).toJSON()).toMatchObject({
      pagamentoExterno: null, situacao: "pendente", divergencia: "cobranca-vinculada-a-outro-pedido",
    });
    expect((await outro.detalhe().expect(200)).body.situacao).toBe("aguardando-pagamento");
    expect((await p.registro()).pagamentoExterno).toBe(vinculado.id);
  });

  test("acompanha estornos parciais e integrais de cobrança duplicada, sem reabrir expedição", async () => {
    const p = await loja.pedido();
    const preferencia = await p.abrir();
    const primeiro = loja.mp.registrar(preferencia, "approved");
    await avisoIpn(loja.app, primeiro.id).expect(200);
    const duplicado = loja.mp.registrar(preferencia, "approved");
    await avisoIpn(loja.app, duplicado.id).expect(200);
    expect((await p.registro()).divergencia).toBe("pagamento-duplicado");

    const { administrador, navegador } = await painel();
    loja.ambiente.pagamento.responsaveisEstorno.push(String(administrador.id));
    const pedido = "/administracao/pedidos/" + p.pedido.id;
    const solicitar = () => navegador.enviar("post", pedido + "/pagamento/solicitacao-estorno", {
      pagamentoExterno: duplicado.id, confirmar: true,
    }).expect(202);
    const resultados = await Promise.all([solicitar(), solicitar()]);
    expect(resultados[0].body).toEqual(resultados[1].body);
    loja.mp.atualizar(duplicado, "approved", { transaction_amount_refunded: "1.23" });
    await avisoIpn(loja.app, duplicado.id).expect(200);
    const detalhe = () => navegador.get(pedido).expect(200).then(({ body }) => body);
    expect((await detalhe()).financeiro.solicitacoes).toEqual([
      expect.objectContaining({ situacao: "parcial", usuarioId: String(administrador.id) }),
    ]);
    expect((await navegador.get(rota + "?fila=estorno").expect(200)).body.itens)
      .toEqual(expect.arrayContaining([expect.objectContaining({ pedidoId: p.pedido.id })]));

    loja.mp.atualizar(loja.mp.pagamentos.get(duplicado.id), "refunded", {
      transaction_amount_refunded: duplicado.transaction_amount,
    });
    await avisoIpn(loja.app, duplicado.id).expect(200);
    expect((await detalhe()).financeiro.solicitacoes[0].situacao).toBe("efetivado");
    expect((await detalhe()).situacao).toBe("excecao-financeira");
    expect((await p.registro()).toJSON()).toMatchObject({
      situacao: "aprovado", pagamentoExterno: primeiro.id, divergencia: null,
    });
    expect((await solicitar()).body).toEqual(resultados[0].body);
    expect((await navegador.get(rota + "?fila=estorno").expect(200)).body.itens)
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ pedidoId: p.pedido.id })]));
  });
});
