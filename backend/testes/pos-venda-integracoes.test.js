const { criarModeloEmail, EMAILS_POS_VENDA } = require("../src/servicos/modelos-email");
const { executarIntegracao } = require("./apoio/carrinho");
const { prepararPagamentos, avisoIpn, novoId } = require("./apoio/mercado-pago");

test("gera e-mail de pós-venda com versões HTML e texto e link para a área autenticada", () => {
  expect(Object.keys(EMAILS_POS_VENDA)).toHaveLength(8);
  for (const tipo of Object.values(EMAILS_POS_VENDA)) {
    const mensagem = criarModeloEmail("https://loja.example.test", tipo, {
      destinatario: "cliente@example.test", nome: "<Cliente>", numero: "MALF-123",
      solicitacaoId: "42",
    });
    expect(mensagem.texto).toContain("https://loja.example.test/#/conta/pos-venda/42");
    expect(mensagem.html).toContain('href="https://loja.example.test/#/conta/pos-venda/42"');
    expect(mensagem.html).toContain("&lt;Cliente&gt;");
    expect(mensagem.html).not.toContain("<Cliente>");
  }
});

executarIntegracao("Conciliação autenticada do pós-venda", () => {
  const loja = prepararPagamentos();

  async function preparar(valor) {
    const compra = await loja.pedido();
    const pagamentoRemoto = loja.mp.registrar(await compra.abrir(), "approved");
    await avisoIpn(loja.app, pagamentoRemoto.id).expect(200);
    const usuario = await loja.conta("administrador");
    loja.ambiente.pagamento.responsaveisEstorno.push(String(usuario.id));
    const servico = loja.pagamentos();
    const pedidoId = compra.pedido.id;
    const solicitacao = {
      id: compra.pedido.id, pedidoId,
      reembolsoCentavos: valor ?? (await compra.registro()).valorCentavos,
    };
    async function consultar(reembolsoExternoId) {
      return servico.consultarEstornoPosVenda({ pedidoId, usuario, reembolsoExternoId });
    }
    async function gravar(operar, consulta, chamada = solicitacao) {
      return loja.banco.transaction(async (transaction) => {
        await servico.exigirResponsavelEstorno(usuario, transaction);
        const pedido = await loja.modelos.Pedido.findByPk(pedidoId, {
          transaction, lock: transaction.LOCK.UPDATE,
        });
        const pagamento = await loja.modelos.Pagamento.findOne({
          where: { pedidoId }, transaction, lock: transaction.LOCK.UPDATE,
        });
        return servico[operar]({ solicitacao: chamada, pedido, pagamento, usuario, consulta, transaction });
      });
    }
    function simularReembolso({
      valorCentavos = solicitacao.reembolsoCentavos, status = "approved", atributos = {},
    } = {}) {
      const id = novoId();
      const { transaction_amount } = pagamentoRemoto;
      const integral = valorCentavos === Math.round(transaction_amount * 100);
      const amount = valorCentavos / 100;
      loja.mp.reembolsos.set(pagamentoRemoto.id + ":" + id, {
        id, payment_id: pagamentoRemoto.id, amount, status, date_created: new Date().toISOString(),
        ...atributos,
      });
      if (status === "approved") {
        loja.mp.atualizar(loja.mp.pagamentos.get(pagamentoRemoto.id), integral ? "refunded" : "approved", {
          transaction_amount_refunded: amount,
        });
      }
      return id;
    }
    return {
      compra, pagamentoRemoto, usuario, solicitacao, servico, consultar, gravar, simularReembolso,
      solicitar: async () => gravar("solicitarEstornoPosVenda", await consultar()),
      confirmar: async (id) => gravar("confirmarEstornoPosVenda", await consultar(id)),
    };
  }

  test.each([125, undefined])("registra, consulta e vincula o estorno de valor %s uma única vez", async (valor) => {
    const fluxo = await preparar(valor);
    const evento = await fluxo.solicitar();
    expect(evento.dados.valor).toBe(fluxo.solicitacao.reembolsoCentavos);
    expect((await fluxo.solicitar()).id).toBe(evento.id);
    const pagamento = await fluxo.compra.registro();
    expect(pagamento.situacao).toBe("aprovado");
    const id = fluxo.simularReembolso();
    const resultados = await Promise.all([fluxo.confirmar(id), fluxo.confirmar(id)]);
    expect(resultados).toEqual([id, id]);
    expect(await loja.modelos.EventoPagamento.count({
      where: { pagamentoId: pagamento.id, tipo: "estorno-pos-venda-confirmado" },
    })).toBe(1);
    expect((await fluxo.compra.registro()).situacao).toBe(valor ? "estorno-parcial" : "estornado");
  });

  test("nega operação fora da lista de responsáveis e rejeita estorno pendente, alheio ou divergente", async () => {
    const fluxo = await preparar(125);
    const pedidoId = fluxo.compra.pedido.id;
    const outro = await loja.conta("administrador");
    await expect(fluxo.servico.consultarEstornoPosVenda({
      pedidoId, usuario: outro,
    })).rejects.toMatchObject({ estadoHttp: 403 });
    await fluxo.solicitar();
    const aberto = fluxo.simularReembolso({ status: "pending" });
    await expect(fluxo.confirmar(aberto)).rejects.toMatchObject({ estadoHttp: 409 });
    const alheio = fluxo.simularReembolso({ atributos: { payment_id: novoId() } });
    await expect(fluxo.confirmar(alheio)).rejects.toMatchObject({ estadoHttp: 409 });
    const divergente = fluxo.simularReembolso({ valorCentavos: 150 });
    await expect(fluxo.confirmar(divergente)).rejects.toMatchObject({ estadoHttp: 409 });
    const correto = fluxo.simularReembolso();
    loja.mp.atualizar(loja.mp.pagamentos.get(fluxo.pagamentoRemoto.id), "charged_back", {
      transaction_amount_refunded: "1.50",
    });
    await expect(fluxo.confirmar(correto)).rejects.toMatchObject({ estadoHttp: 409 });
    expect(await loja.modelos.EventoPagamento.count({
      where: { pagamentoId: (await fluxo.compra.registro()).id, tipo: "estorno-pos-venda-confirmado" },
    })).toBe(0);
  });

  test("serializa solicitações e bloqueia estorno acima do valor da cobrança", async () => {
    const fluxo = await preparar(125);
    const outro = { ...fluxo.solicitacao, id: novoId() };
    const consulta = await fluxo.consultar();
    const excesso = { ...outro, reembolsoCentavos: (await fluxo.compra.registro()).valorCentavos + 1 };
    await expect(fluxo.gravar("solicitarEstornoPosVenda", consulta, excesso))
      .rejects.toMatchObject({ estadoHttp: 409 });
    const resultados = await Promise.allSettled([
      fluxo.gravar("solicitarEstornoPosVenda", consulta),
      fluxo.gravar("solicitarEstornoPosVenda", consulta, outro),
    ]);
    expect(resultados.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(resultados.find(({ status }) => status === "rejected").reason.estadoHttp).toBe(409);
  });
});
