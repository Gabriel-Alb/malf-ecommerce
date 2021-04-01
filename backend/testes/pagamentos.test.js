const { executarIntegracao } = require("./apoio/carrinho");
const { prepararPagamentos, avisoIpn } = require("./apoio/mercado-pago");
const {
  itensPreferencia,
  criarServicoPagamentos,
} = require("../src/servicos/pagamentos");
const {
  centavos,
  enderecoCheckout,
  ErroHttpMercadoPago,
} = require("../src/servicos/mercado-pago");

test("distribui descontos fracionários exatamente, preserva frete e rejeita destinos externos arbitrários", () => {
  const itens = itensPreferencia(
    {
      subtotalCentavos: 103,
      descontoCentavos: 5,
      freteCentavos: 19,
      totalCentavos: 117,
    },
    [
      { id: "1", nome: "Camiseta", quantidade: 3, precoCentavos: 31 },
      { id: "2", nome: "Acessório", quantidade: 1, precoCentavos: 10 },
    ],
  );
  expect(
    itens.map(({ unit_price, quantity }) => [centavos(unit_price), quantity]),
  ).toEqual([
    [29, 1],
    [30, 2],
    [9, 1],
    [19, 1],
  ]);
  expect(centavos("0.29")).toBe(29);
  expect(centavos("1.001")).toBeNull();
  expect(
    enderecoCheckout(
      "https://sandbox.mercadopago.com.br.example.test/checkout/start",
    ),
  ).toBeNull();
  expect(
    enderecoCheckout("https://sandbox.mercadopago.com.br:8443/checkout/start"),
  ).toBeNull();
});

test("só habilita transporte controlado com ambiente explícito de teste", () => {
  const banco = { models: {} };
  const pagamento = {
    habilitado: true,
    conta: "1234",
    token: "APP_USR-ficticio",
  };
  const mock = jest.fn();
  expect(
    criarServicoPagamentos(
      banco,
      {},
      { nome: "desenvolvimento", pagamento },
      mock,
    ).formas(),
  ).toEqual([]);
  expect(
    criarServicoPagamentos(
      banco,
      {},
      { nome: "desenvolvimento", pagamento },
    ).formas(),
  ).toEqual([]);
  expect(
    criarServicoPagamentos(banco, {}, { nome: "teste", pagamento }).formas(),
  ).toEqual([]);
  expect(
    criarServicoPagamentos(
      banco,
      {},
      { nome: "teste", pagamento },
      mock,
    ).formas(),
  ).toHaveLength(1);
  expect(mock).not.toHaveBeenCalled();
});

executarIntegracao("Checkout Pro com PostgreSQL isolado", () => {
  const loja = prepararPagamentos();

  test("cria preferência com valores congelados e limita modalidades e prazo", async () => {
    const cupom = await loja.cupom();
    const p = await loja.pedido({ cupom, quantidade: 2 });
    await p.compra.produto.update({ precoCentavos: 14900 });
    const preferencia = await p.abrir();
    expect(
      preferencia.items.reduce(
        (soma, item) => soma + centavos(item.unit_price) * item.quantity,
        0,
      ),
    ).toBe(p.pedido.totalCentavos);
    expect(preferencia.items.find(({ id }) => id === "frete")).toBeDefined();
    expect(preferencia.payment_methods.installments).toBe(3);
    expect(preferencia.payment_methods.excluded_payment_types).toContainEqual({
      id: "ticket",
    });
    expect(preferencia.expiration_date_to).toBe(p.pedido.reservaExpiraEm);
    expect(preferencia.date_of_expiration).toBe(p.pedido.reservaExpiraEm);
    expect((await p.consultar().expect(200)).body).toMatchObject({
      totalCentavos: p.pedido.totalCentavos,
      provedor: "mercado_pago",
      podeIniciar: true,
    });
  });

  test("rejeita valor vindo do navegador, requisição sem CSRF e pedido de outro usuário", async () => {
    const p = await loja.pedido();
    const outro = await loja.navegador();
    await outro.entrar(await loja.conta());
    await p.iniciar({ valorCentavos: 1 }).expect(422);
    await p.compra.navegador.agente.post("/api/v1" + p.rota).expect(403);
    await outro.get(p.rota).expect(404);
    await outro.enviar("post", p.rota).expect(404);
    await outro.enviar("post", p.rota + "/reconciliacao").expect(404);
    expect((await p.registro()).referenciaExterna).toBeNull();
  });

  test("requisições concorrentes criam uma única preferência sem prender o pedido durante o POST externo", async () => {
    let liberar;
    let chamada;
    const chegou = new Promise((resolve) => {
      chamada = resolve;
    });
    const espera = new Promise((resolve) => {
      liberar = resolve;
    });
    loja.mp.aposCriar = async () => {
      chamada();
      await espera;
    };
    const p = await loja.pedido();
    const antes = loja.mp.criacoes.length;
    const primeira = p
      .iniciar()
      .expect(200)
      .then(({ body }) => body);
    try {
      await chegou;
      const segunda = await p.iniciar().expect(200);
      expect(segunda.body.endereco).toContain("pref_id=");
      expect(loja.mp.criacoes.length - antes).toBe(1);
    } finally {
      liberar();
      await primeira;
    }
  });

  test("reconcilia timeout com criação efetivada e não repete POST ambíguo", async () => {
    const p = await loja.pedido();
    const antes = loja.mp.criacoes.length;
    loja.mp.aposCriar = async () => {
      throw new Error("timeout controlado após enviar");
    };
    await p.iniciar().expect(503);
    expect((await p.registro()).preferenciaId).toBeNull();
    const remota = await p.abrir();
    expect(loja.mp.criacoes.length - antes).toBe(1);
    const outro = await loja.pedido();
    loja.mp.aposCriar = async (preferencia) => {
      loja.mp.preferencias.delete(preferencia.id);
      throw new Error("timeout sem confirmação");
    };
    await outro.iniciar().expect(503);
    await outro.iniciar().expect(409);
    expect(loja.mp.criacoes.length - antes).toBe(2);
    expect(remota).toBeDefined();
  });

  test("impede pagamento de pedido expirado ou já pago", async () => {
    const expirado = await loja.pedido();
    await loja.expirarReserva(expirado.pedido.id);
    await expirado.iniciar().expect(409);
    expect(await loja.pedidos().expirar()).toBeGreaterThanOrEqual(1);
    const p = await loja.pedido();
    const remota = loja.mp.registrar(await p.abrir(), "approved");
    await avisoIpn(loja.app, remota.id).expect(200);
    await p.iniciar().expect(409);
    await p.cancelar().expect(409);
  });

  test("retornos de sucesso, falha e pendência não aceitam estado ou identificador da URL", async () => {
    const p = await loja.pedido();
    await p.abrir();
    for (const tipo of ["sucesso", "falha", "pendente"]) {
      const resposta = await p.compra.navegador
        .get(
          "/pagamentos/retorno/" +
            tipo +
            "/" +
            p.pedido.id +
            "?status=approved&payment_id=1&destino=https://example.test",
        )
        .expect(303);
      expect(resposta.headers.location).toBe(
        loja.ambiente.urlFrontend +
          "/#/conta/pedidos/" +
          p.pedido.id +
          "?retorno=" +
          tipo,
      );
      expect((await p.reconciliar().expect(200)).body.situacao).toBe(
        "pendente",
      );
    }
  });

  test("protege estorno e aprovação administrativa, audita solicitação única mediante confirmação", async () => {
    const p = await loja.pedido();
    const remoto = loja.mp.registrar(await p.abrir(), "approved");
    await avisoIpn(loja.app, remoto.id).expect(200);
    const rota = "/administracao" + p.rota + "/solicitacao-estorno";
    const dados = { pagamentoExterno: remoto.id, confirmar: true };
    await p.compra.navegador.enviar("post", rota, dados).expect(403);
    const administrador = await loja.conta("administrador");
    const painel = await loja.navegador();
    await painel.entrar(administrador);
    await painel.enviar("post", rota, dados).expect(403);
    loja.ambiente.pagamento.responsaveisEstorno.push(String(administrador.id));
    await painel
      .enviar("post", rota, { ...dados, confirmar: false })
      .expect(422);
    const resultados = await Promise.all([
      painel.enviar("post", rota, dados).expect(202),
      painel.enviar("post", rota, dados).expect(202),
    ]);
    expect(resultados[0].body).toEqual(resultados[1].body);
    expect(
      await loja.modelos.RegistroAuditoria.count({
        where: { recursoId: p.pedido.id, acao: "estorno-solicitado" },
      }),
    ).toBe(1);
    expect((await p.registro()).situacao).toBe("aprovado");
    const outro = await loja.pedido();
    await painel
      .enviar("patch", "/administracao/pedidos/" + outro.pedido.id, {
        situacao: "pago",
      })
      .expect(409);
  });
});

executarIntegracao("Recuperação segura da preferência", () => {
  const loja = prepararPagamentos();

  test("uma rejeição definitiva libera uma nova tentativa com referência própria e histórico", async () => {
    const p = await loja.pedido();
    loja.mp.antesCriar = () => {
      throw new ErroHttpMercadoPago(400);
    };
    await p.iniciar().expect(503);
    expect((await p.registro()).referenciaExterna).toBeNull();
    const falha = await loja.modelos.RegistroAuditoria.findOne({
      where: {
        recursoId: p.pedido.id,
        acao: "preferencia-rejeitada",
      },
    });
    expect(falha.detalhes.referenciaExterna).toMatch(/^MALF-/);
    loja.mp.antesCriar = null;
    const preferencia = await p.abrir();
    expect(preferencia.external_reference).not.toBe(
      falha.detalhes.referenciaExterna,
    );
  });
});

executarIntegracao("Integridade da preferência recuperada", () => {
  const loja = prepararPagamentos();

  test("restaura URL ausente de preferência conhecida sem emitir outro POST", async () => {
    const p = await loja.pedido();
    const remoto = await p.abrir();
    const antes = loja.mp.criacoes.length;
    await (await p.registro()).update({ enderecoPagamento: null });
    expect((await p.abrir()).id).toBe(remoto.id);
    expect(loja.mp.criacoes.length).toBe(antes);
  });

  test("mantém bloqueado o redirecionamento se a referência tiver mais de uma preferência", async () => {
    const p = await loja.pedido();
    loja.mp.aposCriar = async (preferencia) => {
      const id = preferencia.id + "-duplicada";
      loja.mp.preferencias.set(id, { ...preferencia, id });
      throw new Error("Conexão interrompida após envio");
    };
    await p.iniciar().expect(503);
    const antes = loja.mp.criacoes.length;
    await p.iniciar().expect(409);
    expect((await p.consultar()).body).toMatchObject({
      podeIniciar: false,
      preferenciaEmAnalise: true,
    });
    await p.reconciliar().expect(200);
    expect(loja.mp.criacoes.length).toBe(antes);
  });
});
