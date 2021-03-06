const {
  executarIntegracao,
  prepararLoja,
  API,
  CARRINHO,
} = require("./apoio/carrinho");

executarIntegracao("Cupons com PostgreSQL isolado", () => {
  const loja = prepararLoja();
  const cupomRota = CARRINHO + "/cupom";
  const administracao = "/administracao/cupons";
  let sequencia = 0;

  function dadosCupom(dados) {
    return {
      codigo: ("TESTE-" + loja.marca + "-" + ++sequencia).toUpperCase(),
      percentualPontosBase: 1250,
      ...dados,
    };
  }

  async function carrinhoComItem() {
    const pessoa = await loja.navegador();
    const { escolha } = await loja.produto({}, { precoCentavos: 10004 });
    await pessoa.adicionar(escolha).expect(201);
    return pessoa;
  }

  test("calcula percentual arredondado e limita valor fixo ao subtotal, sem contabilizar usos", async () => {
    const cupom = await loja.modelos.Cupom.create(
      dadosCupom({ maximoUsos: 1 }),
    );
    const fixo = await loja.modelos.Cupom.create(
      dadosCupom({ percentualPontosBase: null, descontoCentavos: 12000 }),
    );
    const visitante = await carrinhoComItem();
    const aplicar = (codigo, dados) =>
      visitante.enviar("put", cupomRota, { codigo, ...dados });
    const { body } = await aplicar(cupom.codigo.toLowerCase(), {
      descontoCentavos: 10004,
      total: 0,
    }).expect(200);
    expect(body).toMatchObject({
      cupom: cupom.codigo,
      subtotalCentavos: 10004,
      descontoCentavos: 1251,
      totalCentavos: 8753,
    });
    expect((await visitante.get().expect(200)).body.cupom).toBe(cupom.codigo);
    await aplicar(fixo.codigo).expect(409);
    expect(
      (await visitante.enviar("delete", cupomRota).expect(200)).body
        .descontoCentavos,
    ).toBe(0);
    expect((await aplicar(fixo.codigo).expect(200)).body).toMatchObject({
      descontoCentavos: 10004,
      totalCentavos: 0,
    });
    await visitante.enviar("delete", CARRINHO).expect(200);
    expect((await visitante.get().expect(200)).body.cupom).toBeNull();
    expect((await cupom.reload()).usos).toBe(0);
  });

  test("rejeita cupom expirado, futuro, inativo, sem mínimo e com limite total excedido", async () => {
    const visitante = await carrinhoComItem();
    const situacoes = [
      [{ expiraEm: new Date(Date.now() - 60000) }, /expirou/],
      [{ iniciaEm: new Date(Date.now() + 60000) }, /vigente/],
      [{ ativo: false }, /inativo/],
      [{ minimoCentavos: 10005 }, /valor mínimo/],
      [{ maximoUsos: 1, usos: 1 }, /limite/],
    ];
    for (const [dados, mensagem] of situacoes) {
      const { codigo } = await loja.modelos.Cupom.create(dadosCupom(dados));
      const { body } = await visitante
        .enviar("put", cupomRota, { codigo })
        .expect(422);
      expect(body.erro).toMatchObject({ codigo: "cupom-invalido", mensagem });
    }
  });

  test("valida limite por cliente no login com pagamentos aprovados e preserva o desconto para outras contas", async () => {
    const cupom = await loja.modelos.Cupom.create(
      dadosCupom({ maximoUsosPorCliente: 1, usos: 1 }),
    );
    const conta = await loja.conta();
    const pedido = await loja.modelos.Pedido.create({
      numero: cupom.codigo,
      usuarioId: conta.id,
      cupomId: cupom.id,
      cliente: {},
      endereco: {},
      frete: {},
      subtotalCentavos: 10004,
      descontoCentavos: 1251,
      totalCentavos: 8753,
      freteCentavos: 0,
      formaPagamento: "pix",
      parcelas: 1,
    });
    await loja.modelos.Pagamento.create({
      pedidoId: pedido.id,
      forma: "pix",
      parcelas: 1,
      valorCentavos: 8753,
      situacao: "aprovado",
    });
    const primeiro = await carrinhoComItem();
    const provisoria = await primeiro
      .enviar("put", cupomRota, { codigo: cupom.codigo })
      .expect(200);
    expect(provisoria.body.avisos[0]).toMatch(/limite por cliente/);
    await primeiro.entrar(conta);
    const { body } = await primeiro
      .enviar("post", CARRINHO + "/sincronizacao")
      .expect(200);
    expect(body).toMatchObject({ cupom: null, descontoCentavos: 0 });
    expect(body.avisos[0]).toMatch(/Sua conta atingiu o limite/);
    await primeiro
      .enviar("put", cupomRota, { codigo: cupom.codigo })
      .expect(422);

    const segundo = await carrinhoComItem();
    await segundo
      .enviar("put", cupomRota, { codigo: cupom.codigo })
      .expect(200);
    await segundo.entrar(await loja.conta());
    expect(
      (await segundo.enviar("post", CARRINHO + "/sincronizacao").expect(200))
        .body.cupom,
    ).toBe(cupom.codigo);
  });

  test("revalida cupom desativado após aplicação", async () => {
    const cupom = await loja.modelos.Cupom.create(dadosCupom());
    const visitante = await carrinhoComItem();
    await visitante
      .enviar("put", cupomRota, { codigo: cupom.codigo })
      .expect(200);
    await cupom.update({ ativo: false });
    const { body } = await visitante.get().expect(200);
    expect(body).toMatchObject({
      cupom: null,
      descontoCentavos: 0,
      subtotalCentavos: 10004,
      totalCentavos: 10004,
    });
    expect(body.avisos[0]).toMatch(/inativo/);
  });

  test("administra com paginação, autorização, CSRF, unicidade e auditoria", async () => {
    const visitante = await loja.navegador();
    const dados = dadosCupom({ maximoUsosPorCliente: 2, usos: 9 });
    await visitante.get(administracao).expect(401);
    await visitante.entrar(await loja.conta());
    await visitante.enviar("post", administracao, dados).expect(403);
    const administrador = await loja.navegador();
    const conta = await loja.conta("administrador");
    await administrador.entrar(conta);
    await administrador.agente
      .post(API + administracao)
      .send(dados)
      .expect(403);
    const { body } = await administrador
      .enviar("post", administracao, dados)
      .expect(201);
    expect(body).toMatchObject({
      codigo: dados.codigo,
      usos: 0,
      maximoUsosPorCliente: 2,
    });
    await administrador.enviar("post", administracao, dados).expect(422);
    const rota = administracao + "/" + body.id;
    await administrador.get(rota).expect(200);
    await administrador
      .enviar("put", rota, { ...dados, ativo: false })
      .expect(200);
    expect((await administrador.get(rota).expect(200)).body.ativo).toBe(false);
    const pagina = await administrador
      .get(administracao + "?pagina=201&porPagina=1")
      .expect(200);
    expect(pagina.body).toMatchObject({ itens: [], pagina: 201, porPagina: 1 });
    const auditoria = await loja.modelos.RegistroAuditoria.findAll({
      where: { usuarioId: conta.id, recursoId: body.id, tipoRecurso: "cupom" },
      order: [["id", "ASC"]],
    });
    expect(auditoria.map(({ acao }) => acao)).toEqual([
      "cupom-criado",
      "cupom-atualizado",
    ]);
  });
});
