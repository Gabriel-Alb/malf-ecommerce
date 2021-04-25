const criarServicoPedidos = require("../src/servicos/pedidos");
const { executarIntegracao } = require("./apoio/carrinho");
const { prepararCheckout } = require("./apoio/checkout");
const { codigoRastreamento } = require("./apoio/provedores-frete");

executarIntegracao("Pedidos e reservas com PostgreSQL", () => {
  const loja = prepararCheckout();

  async function registrar(compra) {
    const revisao = await compra.revisarCompra();
    const { body } = await compra.confirmar(revisao.id).expect(201);
    return { ...body.pedido, revisao };
  }

  test("confirma, reserva por variação, preserva histórico, limita acesso e permite cancelamento repetido", async () => {
    const cupom = await loja.cupom({ maximoUsos: 1, maximoUsosPorCliente: 1 });
    const compra = await loja.compra({ cupom, quantidade: 2 });
    const { navegador, variacao, produto, contato } = compra;
    const pedido = await registrar(compra);
    expect(pedido).toMatchObject({
      situacao: "aguardando-pagamento",
      situacaoPagamento: "pendente",
      situacaoEnvio: "pendente",
      totalCentavos: 23995,
    });
    const estoque = await variacao.reload();
    expect([estoque.estoque, estoque.reservado]).toEqual([5, 3]);
    expect(await loja.modelos.Cupom.findByPk(cupom.id)).toMatchObject({
      usos: 0,
    });
    expect((await navegador.get().expect(200)).body.itens).toEqual([]);
    expect(
      (await navegador.get("/pedidos?pagina=1&porPagina=20").expect(200)).body,
    ).toMatchObject({
      total: 1,
      pagina: 1,
      itens: [{ id: pedido.id }],
    });
    await navegador
      .get("/pedidos/" + pedido.id + "/pagamento")
      .expect(200, { situacao: "pendente", forma: null, disponivel: false });
    await navegador
      .get("/pedidos/" + pedido.id + "/rastreamento")
      .expect(200, { codigo: "", eventos: [] });

    await produto.update({ nome: "Novo nome", precoCentavos: 14000 });
    await navegador
      .enviar("patch", "/enderecos/" + contato.enderecoId, { numero: "88" })
      .expect(200);
    await cupom.update({ codigo: cupom.codigo + "-NOVO" });
    const { body: detalhe } = await navegador
      .get("/pedidos/" + pedido.id)
      .expect(200);
    expect(detalhe).toMatchObject({
      endereco: { numero: "10" },
      itens: [
        {
          nome: "Peça de teste",
          sku: variacao.sku,
          precoCentavos: 12000,
          cor: "Preta",
          tamanho: "M",
          quantidade: 2,
        },
      ],
      descontoCentavos: 2000,
      frete: { dias: 5 },
      cliente: { nome: compra.usuario.nome },
    });
    expect(detalhe.cliente.email).toBeUndefined();
    expect(detalhe.cliente.cpf).toBeUndefined();
    expect(detalhe.cupom).not.toEqual(cupom.codigo);

    const outro = await loja.navegador();
    await outro.entrar(await loja.conta());
    await outro.get("/pedidos/" + pedido.id).expect(404);
    await outro.get("/pedidos/" + pedido.id + "/rastreamento").expect(404);
    await outro.get("/pedidos/" + pedido.id + "/pagamento").expect(404);
    await outro
      .enviar("post", "/pedidos/" + pedido.id + "/cancelamento")
      .expect(404);
    await outro.get("/administracao/pedidos").expect(403);

    const cancelar = () =>
      navegador.enviar("post", "/pedidos/" + pedido.id + "/cancelamento");
    for (const resposta of await Promise.all([cancelar(), cancelar()])) {
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({
        situacao: "cancelado",
        situacaoPagamento: "cancelado",
        situacaoEnvio: "cancelado",
      });
    }
    expect((await variacao.reload()).reservado).toBe(1);
    await compra.adicionar();
    await navegador
      .enviar("put", "/carrinho/cupom", { codigo: cupom.codigo })
      .expect(200);
  });

  test("devolve a resposta original para a mesma chave, inclusive quando concorrente", async () => {
    const compra = await loja.compra();
    const revisao = await compra.revisarCompra();
    const outraRevisao = await compra.revisarCompra();
    const chave = "idempotencia-mesmo-pedido-2021";
    const resultados = await Promise.all([
      compra.confirmar(revisao.id, chave),
      compra.confirmar(revisao.id, chave),
    ]);
    expect(resultados.map(({ status }) => status).sort()).toEqual([200, 201]);
    expect(resultados[0].body).toEqual(resultados[1].body);
    expect(
      (await compra.confirmar(outraRevisao.id, chave).expect(409)).body.erro
        .codigo,
    ).toBe("idempotencia-conflito");
    await compra.confirmar(revisao.id).expect(409);
    expect(
      await loja.modelos.Pedido.count({
        where: { usuarioId: compra.usuario.id },
      }),
    ).toBe(1);
    expect((await compra.variacao.reload()).reservado).toBe(2);
  });

  test("serializa compradores concorrentes com saldo de uma unidade", async () => {
    const oferta = await loja.produto(
      { pesoGr: 200, comprimentoMm: 200, larguraMm: 160, alturaMm: 20 },
      { estoque: 2 },
    );
    const [a, b] = await Promise.all([
      loja.compra({ oferta }),
      loja.compra({ oferta }),
    ]);
    const [revisaoA, revisaoB] = await Promise.all([
      a.revisarCompra(),
      b.revisarCompra(),
    ]);
    const resultados = await Promise.all([
      a.confirmar(revisaoA.id),
      b.confirmar(revisaoB.id),
    ]);
    expect(resultados.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(
      resultados.find(({ status }) => status === 409).body.erro.codigo,
    ).toBe("estoque-alterado");
    expect((await oferta.variacao.reload()).reservado).toBe(2);
  });

  test("serializa a capacidade global de cupom em compras de produtos diferentes", async () => {
    const cupom = await loja.cupom({ maximoUsos: 1 });
    const [a, b] = await Promise.all([
      loja.compra({ cupom }),
      loja.compra({ cupom }),
    ]);
    const [revisaoA, revisaoB] = await Promise.all([
      a.revisarCompra(),
      b.revisarCompra(),
    ]);
    const resultados = await Promise.all([
      a.confirmar(revisaoA.id),
      b.confirmar(revisaoB.id),
    ]);
    expect(resultados.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(
      resultados.find(({ status }) => status === 409).body.erro.codigo,
    ).toBe("cupom-invalido");
    expect(
      await loja.modelos.Pedido.count({ where: { cupomId: cupom.id } }),
    ).toBe(1);
  });

  test("compromete o limite individual em revisões simultâneas e permite uso por outro cliente", async () => {
    const cupom = await loja.cupom({ maximoUsos: 5, maximoUsosPorCliente: 1 });
    const compra = await loja.compra({ cupom });
    const revisoes = await Promise.all([
      compra.revisarCompra(),
      compra.revisarCompra(),
    ]);
    const respostas = await Promise.all(
      revisoes.map(({ id }) => compra.confirmar(id)),
    );
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 409]);
    await compra.adicionar();
    await compra.navegador
      .enviar("put", "/carrinho/cupom", { codigo: cupom.codigo })
      .expect(422);
    await registrar(await loja.compra({ cupom }));
  });

  test("reverte o pedido, o compromisso de cupom, a reserva, a revisão e a chave após falha tardia", async () => {
    const cupom = await loja.cupom({ maximoUsos: 1 });
    const compra = await loja.compra({ cupom });
    const revisao = await compra.revisarCompra();
    const chave = "rollback-apos-todas-gravacoes-2021";
    const { IdempotenciaPedido, Pedido, ReservaEstoque, RevisaoCheckout } =
      loja.modelos;
    const reservas = await ReservaEstoque.count({
      where: { variacaoId: compra.variacao.id },
    });
    IdempotenciaPedido.addHook("afterCreate", "falha-checkout-teste", () => {
      throw new Error("Falha transacional de teste");
    });
    try {
      await compra.confirmar(revisao.id, chave).expect(500);
    } finally {
      IdempotenciaPedido.removeHook("afterCreate", "falha-checkout-teste");
    }
    expect(
      await IdempotenciaPedido.count({
        where: { escopo: "u:" + compra.usuario.id },
      }),
    ).toBe(0);
    expect(
      await Pedido.count({
        where: { usuarioId: compra.usuario.id, cupomId: cupom.id },
      }),
    ).toBe(0);
    expect(
      await ReservaEstoque.count({ where: { variacaoId: compra.variacao.id } }),
    ).toBe(reservas);
    expect((await compra.variacao.reload()).reservado).toBe(1);
    expect((await RevisaoCheckout.findByPk(revisao.id)).consumidaEm).toBeNull();
    expect((await compra.navegador.get().expect(200)).body.itens).toHaveLength(
      1,
    );
    await compra.confirmar(revisao.id, chave).expect(201);
  });

  test("admin consulta, filtra e cancela com auditoria, mas não aprova pagamento nem expede pendentes", async () => {
    const administrador = await loja.conta("administrador");
    const painel = await loja.navegador();
    await painel.entrar(administrador);
    const pedido = await registrar(await loja.compra());
    const data = pedido.criadoEm.slice(0, 10);
    const filtro =
      "/administracao/pedidos?busca=" +
      pedido.numero +
      "&situacao=aguardando-pagamento&pagamento=pendente";
    expect((await painel.get(filtro).expect(200)).body).toMatchObject({
      total: 1,
      porPagina: 20,
      itens: [{ id: pedido.id }],
    });
    expect(
      (await painel.get(filtro + "&fim=2021-02-06").expect(200)).body.total,
    ).toBe(0);
    await painel.get(filtro + "&inicio=" + data).expect(200);
    const rota = "/administracao/pedidos/" + pedido.id;
    const { body } = await painel.get(rota).expect(200);
    expect(body.situacoesPermitidas).toEqual(["cancelado"]);
    for (const situacao of ["pago", "preparando", "enviado", "expirado"]) {
      await painel.enviar("patch", rota, { situacao }).expect(409);
    }
    await painel
      .enviar("patch", rota, {
        situacao: "aguardando-pagamento",
        rastreamento: codigoRastreamento,
      })
      .expect(409);
    const resultado = await painel
      .enviar("patch", rota, { situacao: "cancelado" })
      .expect(200);
    expect(resultado.body.situacaoPagamento).toBe("cancelado");
    expect(
      await loja.modelos.RegistroAuditoria.findOne({
        where: {
          usuarioId: administrador.id,
          tipoRecurso: "pedido",
          recursoId: pedido.id,
        },
      }),
    ).toMatchObject({
      detalhes: { anterior: "aguardando-pagamento", situacao: "cancelado" },
    });
  });

  test("expede e rastreia um pedido previamente aprovado na fixture isolada", async () => {
    const admin = await loja.navegador();
    await admin.entrar(await loja.conta("administrador"));
    const compra = await loja.compra();
    const pedido = await registrar(compra);
    const { Pedido, Pagamento, ItemPedido, ReservaEstoque } = loja.modelos;
    await Pagamento.update(
      { situacao: "aprovado" },
      { where: { pedidoId: pedido.id } },
    );
    await Pedido.update({ situacao: "pago" }, { where: { id: pedido.id } });
    const item = await ItemPedido.findOne({ where: { pedidoId: pedido.id } });
    await ReservaEstoque.update(
      { situacao: "confirmada", finalizadaEm: new Date() },
      { where: { itemPedidoId: item.id } },
    );
    const editar = (situacao, rastreamento) =>
      admin.enviar("patch", "/administracao/pedidos/" + pedido.id, {
        situacao,
        rastreamento,
      });
    await editar("preparando").expect(200);
    await editar("aguardando-envio").expect(200);
    await editar("enviado").expect(409);
    await editar("enviado", "SQ458226059BR").expect(422);
    expect(
      (
        await editar(
          "enviado",
          "  " + codigoRastreamento.toLowerCase() + "  ",
        ).expect(200)
      ).body,
    ).toMatchObject({
      situacao: "enviado",
      situacaoPagamento: "aprovado",
      situacaoEnvio: "postado",
      rastreamento: codigoRastreamento,
    });
    const rastreio = await compra.navegador
      .get("/pedidos/" + pedido.id + "/rastreamento")
      .expect(200);
    expect(rastreio.body).toMatchObject({
      codigo: codigoRastreamento,
      eventos: [{ descricao: "Objeto entregue" }],
    });
    expect((await editar("entregue").expect(200)).body.situacaoEnvio).toBe(
      "entregue",
    );
  });

  test("expira uma única vez e protege pagamentos aprovados ou vinculados a um provedor", async () => {
    const cupom = await loja.cupom({ maximoUsos: 1 });
    const compra = await loja.compra({ cupom });
    const pedido = await registrar(compra);
    const protegido = await registrar(await loja.compra());
    const pago = await registrar(await loja.compra());
    const { Pagamento, Pedido } = loja.modelos;
    await Pagamento.update(
      { provedor: "fixture-isolada" },
      { where: { pedidoId: protegido.id } },
    );
    await Pagamento.update(
      { situacao: "aprovado" },
      { where: { pedidoId: pago.id } },
    );
    await Pedido.update({ situacao: "pago" }, { where: { id: pago.id } });
    const servico = criarServicoPedidos(loja.banco);
    const futuro = new Date(Date.now() + 3600000);
    const contagens = await Promise.all([
      servico.expirar(futuro),
      servico.expirar(futuro),
    ]);
    expect(contagens[0] + contagens[1]).toBeGreaterThan(0);
    expect(await servico.expirar(futuro)).toBe(0);
    expect((await Pedido.findByPk(pedido.id)).situacao).toBe("expirado");
    expect((await Pedido.findByPk(protegido.id)).situacao).toBe(
      "aguardando-pagamento",
    );
    expect((await Pedido.findByPk(pago.id)).situacao).toBe("pago");
    expect((await compra.variacao.reload()).reservado).toBe(1);
    await registrar(await loja.compra({ cupom }));
  });
});
