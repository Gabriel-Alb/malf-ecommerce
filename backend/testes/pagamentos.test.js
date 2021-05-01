const { executarIntegracao } = require("./apoio/carrinho");
const { prepararPagamentos, avisoIpn } = require("./apoio/mercado-pago");
const { lerAmbiente } = require("../src/configuracoes/ambiente");
const { estadoFinanceiro } = require("../src/servicos/estado-pagamento");
const { criarServicoPreferencias } = require("../src/servicos/preferencias-pagamento");
const {
  itensPreferencia,
  criarServicoPagamentos,
} = require("../src/servicos/pagamentos");
const {
  centavos,
  enderecoCheckout,
  ErroHttpMercadoPago,
  criarMercadoPago,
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

test("rejeita um estado do provedor que depende de coerção para parecer aprovado", () => {
  const dados = { transaction_amount: 10, status: ["approved"] };
  expect(estadoFinanceiro(dados).situacao).toBeNull();
  expect(estadoFinanceiro({ ...dados, status: "approved" }).situacao).toBe("aprovado");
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

test("separa o transporte controlado, o sandbox legado e os modos comerciais", () => {
  const fonte = {
    SESSAO_SEGREDO: "segredo-exclusivo-da-validacao-unitaria",
    PAGAMENTO_HABILITADO: "true",
    MERCADO_PAGO_IDENTIFICADOR_CONTA: "123",
    MERCADO_PAGO_ACCESS_TOKEN: "APP_USR-formato",
    MERCADO_PAGO_SEGREDO_WEBHOOK: "segredo-exclusivo-da-validacao-unitaria",
    URL_FRONTEND: "https://loja.example.test",
    URL_BACKEND: "https://api.example.test",
  };
  for (const ambiente of ["homologacao", "producao"]) {
    const modo = { ...fonte, MERCADO_PAGO_AMBIENTE: ambiente };
    expect(lerAmbiente(modo).pagamento).toMatchObject({ ambiente, comercial: true, protocolo: "webhook" });
    for (const alteracao of [
      { AMBIENTE: "teste" },
      { AMBIENTE: "demonstracao" },
      { URL_BACKEND: "http://localhost:3000" },
      { MERCADO_PAGO_PROTOCOLO: "ipn" },
      { MERCADO_PAGO_ACCESS_TOKEN: "TEST-formato" },
    ]) {
      expect(() => lerAmbiente({ ...modo, ...alteracao })).toThrow("Mercado Pago");
    }
  }
  expect(() => lerAmbiente(fonte)).toThrow("Mercado Pago");
  expect(lerAmbiente({ ...fonte, MERCADO_PAGO_ACCESS_TOKEN: "TEST-formato" }).pagamento)
    .toMatchObject({ ambiente: "sandbox", protocolo: "ipn" });
});

test.each([
  ["homologacao", ["test_user"], true],
  ["homologacao", [], false],
  ["producao", [], true],
  ["producao", ["test_user"], false],
])("valida identidade do recebedor em %s com tags %j antes de criar", async (ambiente, tags, permitido) => {
  const transporte = jest.fn(async (url) => url.pathname === "/users/me"
    ? { id: 123, site_id: "MLB", tags }
    : { id: "123-preferencia" });
  const cliente = criarMercadoPago({ ambiente, comercial: true, conta: "123" }, transporte);
  if (!permitido) {
    await expect(cliente.criarPreferencia({})).rejects.toMatchObject({ estadoHttp: 503 });
    expect(transporte).toHaveBeenCalledTimes(1);
    return;
  }
  await Promise.all([cliente.verificarConta(), cliente.criarPreferencia({})]);
  expect(transporte.mock.calls.map(([url]) => url.href)).toEqual([
    "https://api.mercadolibre.com/users/me",
    "https://api.mercadopago.com/checkout/preferences",
  ]);
});

test("valida o link e as condições refletidas antes de vincular uma preferência comercial", async () => {
  const criadoEm = new Date();
  const pedido = {
    id: "1", criadoEm, subtotalCentavos: 100, descontoCentavos: 0,
    freteCentavos: 100, totalCentavos: 200,
  };
  const pagamento = {
    referenciaExterna: "MALF-referencia",
    contextoProvedor: { pix: false, parcelas: 2 },
    preferenciaExpiraEm: new Date(criadoEm.getTime() + 1800000),
    update: jest.fn(),
  };
  const ambiente = {
    urlBackend: "https://api.example.test",
    pagamento: { comercial: true, conta: "123", pix: true, parcelas: 3 },
  };
  const mercadoPago = { criarPreferencia: jest.fn() };
  const servico = criarServicoPreferencias({
    banco: { transaction: (acao) => acao({}) },
    pedidos: { reservarAlteracao: async () => ({ pedido, pagamento }) },
    ambiente, mercadoPago, auditar: jest.fn(),
  });
  const dados = servico.dados(pedido, pagamento, [{ id: "1", nome: "Peça", quantidade: 1, precoCentavos: 100 }]);
  expect(dados).toMatchObject({ auto_return: "approved", payment_methods: { installments: 2 } });
  expect(dados.payment_methods.excluded_payment_types).toContainEqual({ id: "bank_transfer" });

  const id = "123-preferencia";
  const url = "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=" + id;
  const resposta = { ...dados, id, collector_id: 123, init_point: url };
  mercadoPago.criarPreferencia.mockResolvedValueOnce({
    ...resposta, payment_methods: { ...dados.payment_methods, installments: 3 },
  }).mockResolvedValueOnce(resposta);
  await expect(servico.criar(pedido.id, dados)).rejects.toMatchObject({ estadoHttp: 503 });
  expect(pagamento.update).not.toHaveBeenCalled();
  await servico.criar(pedido.id, dados);
  expect(pagamento.update).toHaveBeenCalledWith(expect.objectContaining({ preferenciaId: id, enderecoPagamento: url }), expect.any(Object));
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

  test("isola o checkout vinculado a outra conta e preserva a referência original", async () => {
    const p = await loja.pedido();
    const preferencia = await p.abrir();
    const registro = await p.registro();
    await registro.update({ contextoProvedor: { ...registro.contextoProvedor, conta: "99" } });
    const anteriores = loja.mp.criacoes.length;
    await p.iniciar().expect(409);
    await p.reconciliar().expect(503);
    await avisoIpn(loja.app, loja.mp.registrar(preferencia, "approved").id).expect(200);
    expect(await registro.reload()).toMatchObject({
      referenciaExterna: preferencia.external_reference,
      situacao: "pendente",
    });
    expect(loja.mp.criacoes).toHaveLength(anteriores);
  });

  test("preserva o Pix contratado para uma preferência após desativá-lo na captura de novos pedidos", async () => {
    const p = await loja.pedido();
    const preferencia = await p.abrir();
    const registro = await p.registro();
    expect(registro.contextoProvedor).toMatchObject({ pix: true, parcelas: 3 });
    loja.ambiente.pagamento.pix = false;
    try {
      const remoto = loja.mp.registrar(preferencia, "approved", {
        payment_type_id: "bank_transfer",
        payment_method_id: "pix",
      });
      await avisoIpn(loja.app, remoto.id).expect(200);
      expect(await registro.reload()).toMatchObject({ situacao: "aprovado", forma: "pix" });
    } finally {
      loja.ambiente.pagamento.pix = true;
    }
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
