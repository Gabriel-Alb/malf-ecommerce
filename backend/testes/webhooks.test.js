const { executarIntegracao } = require("./apoio/carrinho");
const { codigoRastreamento } = require("./apoio/provedores-frete");
const {
  prepararPagamentos,
  avisoIpn,
  avisoAssinado,
  novoId,
} = require("./apoio/mercado-pago");

executarIntegracao(
  "IPN e confirmação financeira em transações PostgreSQL",
  () => {
    const loja = prepararPagamentos();
    const ipn = (id, tipo) => avisoIpn(loja.app, id, tipo);

    test("rejeita notificação inválida e aceita ordem comercial somente como indicação de consulta", async () => {
      await ipn("abc").expect(400);
      await ipn("100", "outro").expect(400);
      const p = await loja.pedido();
      const pagamento = loja.mp.registrar(await p.abrir(), "pending");
      await ipn(pagamento.order.id, "merchant_order").expect(200);
      expect((await p.consultar()).body).toMatchObject({
        situacao: "pendente",
        podeIniciar: false,
      });
      loja.mp.atualizar(pagamento, "in_process");
      await ipn(pagamento.id).expect(200);
      expect((await p.registro()).situacao).toBe("em-analise");
      loja.mp.atualizar(pagamento, "rejected", {
        status_detail: "cc_rejected_other_reason",
        date_last_updated: new Date(Date.now() + 2000).toISOString(),
      });
      await ipn(pagamento.id).expect(200);
      expect((await p.consultar()).body).toMatchObject({
        situacao: "recusado",
        podeIniciar: true,
      });
    });

    test("aprova e consolida estoque e cupom uma única vez sob notificações paralelas e fora de ordem", async () => {
      const cupom = await loja.cupom({ maximoUsos: 1 });
      const p = await loja.pedido({ cupom, quantidade: 2 });
      const aprovado = loja.mp.registrar(await p.abrir(), "approved");
      await Promise.all([
        ipn(aprovado.id).expect(200),
        ipn(aprovado.id).expect(200),
        ipn(aprovado.id).expect(200),
      ]);
      expect((await p.detalhe().expect(200)).body).toMatchObject({
        situacao: "pago",
        situacaoPagamento: "aprovado",
      });
      expect(await p.compra.variacao.reload()).toMatchObject({
        estoque: 3,
        reservado: 1,
      });
      expect((await cupom.reload()).usos).toBe(1);
      const pagamento = await p.registro();
      expect(
        await loja.modelos.EventoPagamento.count({
          where: { pagamentoId: pagamento.id, tipo: "confirmacao" },
        }),
      ).toBe(1);
      loja.mp.pagamentos.set(aprovado.id, {
        ...aprovado,
        status: "pending",
        date_last_updated: new Date(Date.now() - 1000).toISOString(),
      });
      await ipn(aprovado.id).expect(200);
      expect((await p.registro()).situacao).toBe("aprovado");
      expect(
        await loja.modelos.EventoPagamento.count({
          where: { pagamentoId: pagamento.id, tipo: "ignorado" },
        }),
      ).toBe(1);
    });

    test.each([
      ["valor-divergente", { transaction_amount: "0.01" }],
      ["moeda-divergente", { currency_id: "USD" }],
      ["conta-divergente", { collector_id: 1 }],
      ["ambiente-divergente", { live_mode: true }],
      [
        "modalidade-divergente",
        { payment_type_id: "ticket", payment_method_id: "bolbradesco" },
      ],
    ])("registra %s sem aprovar", async (motivo, alteracao) => {
      const p = await loja.pedido();
      const pagamento = loja.mp.registrar(
        await p.abrir(),
        "approved",
        alteracao,
      );
      await ipn(pagamento.id).expect(200);
      expect(await p.registro()).toMatchObject({
        situacao: "pendente",
        divergencia: motivo,
        aprovadoEm: null,
      });
      expect((await p.consultar()).body).toMatchObject({ podeIniciar: false, emRevisaoFinanceira: true });
      await p.iniciar().expect(409);
      expect(await p.compra.variacao.reload()).toMatchObject({
        estoque: 5,
        reservado: 2,
      });
      const admin = await loja.navegador();
      await admin.entrar(await loja.conta("administrador"));
      const lista = await admin
        .get("/administracao/pedidos?divergencia=sim")
        .expect(200);
      expect(lista.body.itens).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: p.pedido.id,
            divergenciaFinanceira: true,
          }),
        ]),
      );
    });

    test("rejeita associação com preferência de outro pedido", async () => {
      const p = await loja.pedido();
      const outro = await loja.pedido();
      const pagamento = loja.mp.registrar(await p.abrir(), "approved");
      const preferencia = await outro.abrir();
      loja.mp.ordens.get(pagamento.order.id).preference_id = preferencia.id;
      await ipn(pagamento.id).expect(200);
      expect(await p.registro()).toMatchObject({
        situacao: "pendente",
        divergencia: "tentativa-divergente",
      });
      expect((await outro.registro()).situacao).toBe("pendente");
    });

    test("recusa referência trocada entre o pagamento e a ordem comercial", async () => {
      const p = await loja.pedido();
      const outro = await loja.pedido();
      const preferencia = await p.abrir();
      const outra = await outro.abrir();
      const pagamento = loja.mp.registrar(preferencia, "approved", {
        external_reference: outra.external_reference,
      });
      await ipn(pagamento.id).expect(200);
      expect((await p.registro()).situacao).toBe("pendente");
      expect(await outro.registro()).toMatchObject({
        situacao: "pendente",
        divergencia: "tentativa-divergente",
      });
    });

    test("PIX pendente pode expirar, mesmo com preferência vinculada", async () => {
      const p = await loja.pedido();
      const pagamento = loja.mp.registrar(await p.abrir(), "pending", {
        payment_type_id: "bank_transfer",
        payment_method_id: "pix",
      });
      await ipn(pagamento.id).expect(200);
      await loja.expirarReserva(p.pedido.id);
      loja.mp.atualizar(pagamento, "cancelled", { status_detail: "expired" });
      await Promise.all([
        ipn(pagamento.id).expect(200),
        loja.pedidos().expirar(),
      ]);
      expect((await p.registro()).situacao).toBe("expirado");
      expect((await p.detalhe()).body.situacao).toBe("expirado");
      expect(await p.compra.variacao.reload()).toMatchObject({
        estoque: 5,
        reservado: 1,
      });
    });

    test("aprovação após liberação ou concorrente à expiração registra recebimento sem expedir", async () => {
      const cupom = await loja.cupom();
      const p = await loja.pedido({ cupom });
      const pagamento = loja.mp.registrar(await p.abrir(), "approved");
      await loja.expirarReserva(p.pedido.id);
      await Promise.all([
        loja.pedidos().expirar(),
        ipn(pagamento.id).expect(200),
      ]);
      expect((await p.detalhe()).body).toMatchObject({
        situacao: "excecao-financeira",
        situacaoPagamento: "aprovado",
        situacaoEnvio: "cancelado",
      });
      expect((await cupom.reload()).usos).toBe(0);
      expect(await p.compra.variacao.reload()).toMatchObject({
        estoque: 5,
        reservado: 1,
      });
    });

    test("duas cobranças aprovadas preservam a primeira baixa de estoque", async () => {
      const p = await loja.pedido();
      const preferencia = await p.abrir();
      const a = loja.mp.registrar(preferencia, "approved");
      const b = loja.mp.registrar(preferencia, "approved");
      await Promise.all([ipn(a.id).expect(200), ipn(b.id).expect(200)]);
      expect(await p.registro()).toMatchObject({
        divergencia: "pagamento-duplicado",
        situacao: "aprovado",
      });
      expect((await p.detalhe()).body.situacao).toBe("excecao-financeira");
      expect(await p.compra.variacao.reload()).toMatchObject({
        estoque: 4,
        reservado: 1,
      });
    });

    test("cancelamento local durante consulta externa preserva aprovação tardia para análise", async () => {
      const p = await loja.pedido();
      const pagamento = loja.mp.registrar(await p.abrir(), "approved");
      let continuar, avisar;
      const chegou = new Promise((resolve) => {
        avisar = resolve;
      });
      const espera = new Promise((resolve) => {
        continuar = resolve;
      });
      loja.mp.aoConsultar = async () => {
        avisar();
        await espera;
      };
      const aviso = ipn(pagamento.id)
        .expect(200)
        .then((resposta) => resposta);
      try {
        await chegou;
        await p.cancelar().expect(200);
      } finally {
        continuar();
        await aviso;
      }
      expect((await p.detalhe()).body).toMatchObject({
        situacao: "excecao-financeira",
        situacaoPagamento: "aprovado",
      });
      expect(await p.compra.variacao.reload()).toMatchObject({
        estoque: 5,
        reservado: 1,
      });
    });

    test("estorno parcial, estorno integral e contestação preservam expedição e estoque físico", async () => {
      const p = await loja.pedido();
      const pagamento = loja.mp.registrar(await p.abrir(), "approved");
      await ipn(pagamento.id).expect(200);
      const admin = await loja.navegador();
      await admin.entrar(await loja.conta("administrador"));
      for (const situacao of ["preparando", "aguardando-envio", "enviado"]) {
        await admin
          .enviar("patch", "/administracao/pedidos/" + p.pedido.id, {
            situacao,
            ...(situacao === "enviado"
              ? { rastreamento: codigoRastreamento }
              : {}),
          })
          .expect(200);
      }
      loja.mp.atualizar(pagamento, "approved", {
        transaction_amount_refunded: 10,
      });
      await ipn(pagamento.id).expect(200);
      expect((await p.registro()).situacao).toBe("estorno-parcial");
      loja.mp.atualizar(loja.mp.pagamentos.get(pagamento.id), "charged_back");
      await ipn(pagamento.id).expect(200);
      expect((await p.registro()).situacao).toBe("contestado");
      loja.mp.atualizar(loja.mp.pagamentos.get(pagamento.id), "refunded", {
        transaction_amount_refunded: pagamento.transaction_amount,
      });
      await ipn(pagamento.id).expect(200);
      expect((await p.detalhe()).body).toMatchObject({
        situacao: "enviado",
        situacaoPagamento: "estornado",
        situacaoEnvio: "postado",
      });
      await admin
        .enviar("patch", "/administracao/pedidos/" + p.pedido.id, {
          situacao: "entregue",
        })
        .expect(200);
      expect(await p.compra.variacao.reload()).toMatchObject({
        estoque: 4,
        reservado: 1,
      });
    });

    test("faz rollback integral em falha de auditoria e reprocessa pelo comando em lote", async () => {
      const cupom = await loja.cupom();
      const p = await loja.pedido({ cupom });
      const remoto = loja.mp.registrar(await p.abrir(), "approved");
      const modelo = loja.modelos.RegistroAuditoria;
      const original = modelo.create.bind(modelo);
      const falhar = jest
        .spyOn(modelo, "create")
        .mockImplementation((dados, opcoes) => {
          if (dados.acao === "pagamento-confirmacao")
            throw new Error("Falha controlada");
          return original(dados, opcoes);
        });
      try {
        await ipn(remoto.id).expect(500);
        expect((await p.detalhe()).body.situacao).toBe("aguardando-pagamento");
        expect((await p.registro()).situacao).toBe("pendente");
        expect(await p.compra.variacao.reload()).toMatchObject({
          estoque: 5,
          reservado: 2,
        });
        expect((await cupom.reload()).usos).toBe(0);
      } finally {
        falhar.mockRestore();
      }
      await loja.modelos.EventoPagamento.update(
        { tentarApos: new Date(0) },
        { where: { tipo: "notificacao", aplicadoEm: null } },
      );
      expect(
        (await loja.pagamentos().reconciliar()).avisos,
      ).toBeGreaterThanOrEqual(1);
      expect((await p.registro()).situacao).toBe("aprovado");
      expect((await loja.pagamentos().reconciliar()).avisos).toBe(0);
      expect((await cupom.reload()).usos).toBe(1);
    });
  },
);

executarIntegracao("Webhook assinado atual", () => {
  const loja = prepararPagamentos({ MERCADO_PAGO_PROTOCOLO: "webhook" });
  test("exige assinatura, timestamp e correspondência do recurso e revalida a API autenticada", async () => {
    const p = await loja.pedido();
    const pagamento = loja.mp.registrar(await p.abrir(), "approved");
    await avisoIpn(loja.app, pagamento.id).expect(400);
    await avisoAssinado(loja.app, pagamento.id, { segredo: "outro" }).expect(
      401,
    );
    await avisoAssinado(loja.app, pagamento.id, {
      tempo: String(Date.now() - 360000),
    }).expect(401);
    await avisoAssinado(loja.app, pagamento.id, { corpoId: "123" }).expect(400);
    expect((await p.registro()).situacao).toBe("pendente");
    loja.mp.aoConsultar = jest.fn();
    await avisoAssinado(loja.app, pagamento.id).expect(200);
    expect(loja.mp.aoConsultar).not.toHaveBeenCalled();
    expect((await p.registro()).situacao).toBe("pendente");
    expect(await loja.pagamentos().processarAvisos()).toEqual({ avisos: 1, erros: 0 });
    expect((await p.registro()).situacao).toBe("aprovado");
  });
});

executarIntegracao("Consolidação de avisos e exceções financeiras", () => {
  const loja = prepararPagamentos();

  test("IPN sem recurso confirmado pelo fornecedor não grava notificação pendente", async () => {
    const id = novoId();
    await avisoIpn(loja.app, id).expect(503);
    expect(
      await loja.modelos.EventoPagamento.count({
        where: { tipo: "notificacao", dados: { id } },
      }),
    ).toBe(0);
  });

  test("reconhece uma contestação mesmo se o provedor omitir o estorno parcial já confirmado", async () => {
    const p = await loja.pedido();
    const remoto = loja.mp.registrar(await p.abrir(), "approved");
    await avisoIpn(loja.app, remoto.id).expect(200);
    loja.mp.atualizar(remoto, "approved", { transaction_amount_refunded: 10 });
    await avisoIpn(loja.app, remoto.id).expect(200);
    loja.mp.atualizar(loja.mp.pagamentos.get(remoto.id), "charged_back", {
      transaction_amount_refunded: null,
    });
    await avisoIpn(loja.app, remoto.id).expect(200);
    expect((await p.registro()).situacao).toBe("contestado");
    const evento = await loja.modelos.EventoPagamento.findOne({
      where: { pagamentoId: (await p.registro()).id, tipo: "confirmacao" },
      order: [["id", "DESC"]],
    });
    expect(evento.dados).toMatchObject({
      situacao: "contestado",
      reembolsado: 1000,
    });
  });

  test("não reduz estorno acumulado nem libera expedição diante de uma divergência confirmada", async () => {
    const p = await loja.pedido();
    const remoto = loja.mp.registrar(await p.abrir(), "approved");
    await avisoIpn(loja.app, remoto.id).expect(200);
    const admin = await loja.navegador();
    await admin.entrar(await loja.conta("administrador"));
    const antes = (await admin.get("/administracao/painel").expect(200)).body
      .indicadores;
    loja.mp.atualizar(remoto, "approved", { transaction_amount: 1 });
    await avisoIpn(loja.app, remoto.id).expect(200);
    await admin
      .enviar("patch", "/administracao/pedidos/" + p.pedido.id, {
        situacao: "preparando",
      })
      .expect(409);
    loja.mp.atualizar(remoto, "approved", { transaction_amount_refunded: 10 });
    await avisoIpn(loja.app, remoto.id).expect(200);
    loja.mp.atualizar(loja.mp.pagamentos.get(remoto.id), "approved", {
      transaction_amount_refunded: 0,
    });
    await avisoIpn(loja.app, remoto.id).expect(200);
    expect((await p.registro()).situacao).toBe("estorno-parcial");
    const depois = (await admin.get("/administracao/painel").expect(200)).body
      .indicadores;
    expect(depois.valorBrutoConfirmadoCentavos).toBe(
      antes.valorBrutoConfirmadoCentavos,
    );
    expect(depois.valorEstornadoCentavos - antes.valorEstornadoCentavos).toBe(
      1000,
    );
    expect(antes.saldoConfirmadoCentavos - depois.saldoConfirmadoCentavos).toBe(
      1000,
    );
  });
});

executarIntegracao("Deduplicação de webhooks já verificados", () => {
  const loja = prepararPagamentos({ MERCADO_PAGO_PROTOCOLO: "webhook" });

  test("deduplica a mesma assinatura mesmo que o identificador do corpo mude", async () => {
    const p = await loja.pedido();
    const remoto = loja.mp.registrar(await p.abrir(), "approved");
    const tempo = String(Date.now());
    loja.mp.aoConsultar = jest.fn();
    await avisoAssinado(loja.app, remoto.id, { tempo }).expect(200);
    await avisoAssinado(loja.app, remoto.id, { tempo }).expect(200);
    expect(await loja.pagamentos().processarAvisos()).toEqual({ avisos: 1, erros: 0 });
    expect(loja.mp.aoConsultar).toHaveBeenCalledTimes(1);
  });
});
