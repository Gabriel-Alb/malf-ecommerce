const { executarIntegracao } = require("./apoio/carrinho");
const { prepararCheckout, endereco } = require("./apoio/checkout");

executarIntegracao("Checkout com PostgreSQL", () => {
  const loja = prepararCheckout();

  test("persiste titular, itens, valores e validade sem comprometer estoque ou cupom", async () => {
    const cupom = await loja.cupom();
    const compra = await loja.compra({
      cupom,
      quantidade: 2,
      enderecoManual: true,
    });
    const revisao = await compra.revisarCompra();
    expect(revisao).toMatchObject({
      subtotalCentavos: 24000,
      descontoCentavos: 2000,
      totalCentavos: 23995,
      endereco: { cep: endereco.cep },
      frete: { codigo: "pac", precoCentavos: 1995, dias: 5 },
    });
    const persistida = await loja.modelos.RevisaoCheckout.findByPk(revisao.id);
    const carrinho = await loja.modelos.Carrinho.findByPk(
      persistida.carrinhoId,
    );
    expect(carrinho.usuarioId).toBe(compra.usuario.id);
    expect(persistida.versaoCarrinho).toBe(carrinho.versao);
    expect(persistida.itens[0]).toMatchObject({
      quantidade: 2,
      variacaoId: compra.variacao.id,
      precoCentavos: 12000,
    });
    expect(persistida.cupom.id).toBe(cupom.id);
    expect(new Date(revisao.expiraEm).getTime()).toBeLessThanOrEqual(
      new Date(compra.entrega.expiraEm).getTime(),
    );
    expect((await compra.variacao.reload()).reservado).toBe(1);
    expect(
      await loja.modelos.Pedido.count({ where: { cupomId: cupom.id } }),
    ).toBe(0);
  });

  test("recusa carrinho vazio, produto indisponível e variação inválida", async () => {
    const compra = await loja.compra();
    const { navegador, produto, entrega } = compra;
    await navegador
      .adicionar({ ...compra.escolha, variacaoId: "9999999999", quantidade: 1 })
      .expect(422);
    await produto.update({ ativo: false });
    expect(
      (await compra.revisar(entrega.id).expect(409)).body.erro.codigo,
    ).toBe("estoque-alterado");
    await navegador.enviar("delete", "/carrinho").expect(200);
    expect(
      (await compra.revisar(entrega.id).expect(422)).body.erro.campos.carrinho,
    ).toBeDefined();
  });

  test("rejeita revisão expirada, cotação vencida e cotação ou revisão de outra conta", async () => {
    const compra = await loja.compra();
    const revisao = await compra.revisarCompra();
    const outra = await loja.compra();
    await outra.revisar(compra.entrega.id).expect(404);
    await outra.confirmar(revisao.id).expect(404);
    const datas = {
      criadoEm: new Date(Date.now() - 8000),
      expiraEm: new Date(Date.now() - 4000),
    };
    await loja.modelos.RevisaoCheckout.update(datas, {
      where: { id: revisao.id },
      silent: true,
    });
    expect(
      (await compra.confirmar(revisao.id).expect(409)).body.erro.codigo,
    ).toBe("revisao-expirada");
    await loja.modelos.CotacaoFrete.update(datas, {
      where: { id: compra.entrega.id },
      silent: true,
    });
    expect(
      (await compra.revisar(compra.entrega.id).expect(409)).body.erro.codigo,
    ).toBe("cotacao-expirada");
  });

  test.each([
    [
      "preço",
      "preco-alterado",
      ({ produto }) => produto.update({ precoCentavos: 13000 }),
    ],
    [
      "estoque",
      "estoque-alterado",
      ({ variacao }) => variacao.update({ estoque: 1 }),
    ],
    [
      "logística",
      "cotacao-expirada",
      ({ produto }) => produto.update({ pesoGr: 260 }),
    ],
  ])("exige nova revisão após mudança de %s", async (_, codigo, mudar) => {
    const compra = await loja.compra();
    const revisao = await compra.revisarCompra();
    await mudar(compra);
    expect(
      (await compra.confirmar(revisao.id).expect(409)).body.erro.codigo,
    ).toBe(codigo);
    expect(
      await loja.modelos.Pedido.count({
        where: { usuarioId: compra.usuario.id },
      }),
    ).toBe(0);
  });

  test("preserva revisão com saldo suficiente e atualização sem efeito comercial", async () => {
    const compra = await loja.compra();
    const revisao = await compra.revisarCompra();
    await compra.variacao.update({ estoque: 3 });
    await compra.produto.update({ descricao: "Descrição atualizada" });
    const { body } = await compra.navegador.get().expect(200);
    await compra.navegador
      .enviar("patch", "/carrinho/itens/" + body.itens[0].linhaId, {
        quantidade: 1,
      })
      .expect(200);
    const chave = "checkout-revisao-preservada";
    const primeira = await compra.confirmar(revisao.id, chave).expect(201);
    const repetida = await compra.confirmar(revisao.id, chave).expect(200);
    expect(repetida.body).toEqual(primeira.body);
    expect((await compra.variacao.reload()).reservado).toBe(2);
  });

  test("invalida a revisão após alteração da sacola ou do endereço", async () => {
    const compra = await loja.compra();
    const revisao = await compra.revisarCompra();
    await compra.navegador
      .enviar("patch", "/enderecos/" + compra.contato.enderecoId, {
        numero: "20",
      })
      .expect(200);
    expect(
      (await compra.confirmar(revisao.id).expect(409)).body.erro.codigo,
    ).toBe("cotacao-expirada");
    const entrega = (await compra.cotar().expect(200)).body;
    const nova = (await compra.revisar(entrega.id).expect(201)).body;
    await compra.adicionar();
    expect((await compra.confirmar(nova.id).expect(409)).body.erro.codigo).toBe(
      "carrinho-alterado",
    );
  });

  test.each([
    { ativo: false },
    { expiraEm: new Date(2021, 1, 6) },
    { minimoCentavos: 20000 },
  ])("revalida a elegibilidade do cupom na confirmação", async (atributos) => {
    const cupom = await loja.cupom();
    const compra = await loja.compra({ cupom });
    const revisao = await compra.revisarCompra();
    await cupom.update(atributos);
    expect(
      (await compra.confirmar(revisao.id).expect(409)).body.erro.codigo,
    ).toBe("cupom-invalido");
  });

  test("exige sessão, CSRF e chave, e ignora preços enviados para revisão", async () => {
    const visitante = await loja.navegador();
    await visitante.enviar("post", "/pedidos", { resumoId: "1" }).expect(401);
    const compra = await loja.compra();
    const { body } = await compra.navegador
      .enviar("post", "/checkout/revisoes", {
        ...compra.contato,
        cotacaoId: compra.entrega.id,
        codigoFrete: "pac",
        totalCentavos: 1,
      })
      .expect(201);
    expect(body.totalCentavos).toBe(13995);
    await compra.navegador
      .enviar("post", "/pedidos", { resumoId: body.id })
      .expect(422);
    await compra.navegador.agente
      .post("/api/v1/pedidos")
      .send({ resumoId: body.id })
      .expect(403);
  });
});
