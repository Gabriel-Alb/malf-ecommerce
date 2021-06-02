const { randomBytes } = require("crypto");
const { executarIntegracao } = require("./apoio/carrinho");
const { prepararPagamentos, novoId } = require("./apoio/mercado-pago");
const { codigoRastreamento } = require("./apoio/provedores-frete");

executarIntegracao("Pós-venda em PostgreSQL", () => {
  const transporteEmail = { enviar: jest.fn() };
  const loja = prepararPagamentos({}, { transporteEmail });
  const novaChave = () => randomBytes(16).toString("hex");
  const codigoValido = () => {
    const numeros = randomBytes(8).map((x) => x % 10);
    const soma = [8, 6, 4, 2, 3, 5, 9, 7].reduce((valor, peso, i) => valor + numeros[i] * peso, 0);
    const digito = 11 - soma % 11;
    return "SS" + Array.from(numeros).join("") + (digito === 11 ? 5 : digito === 10 ? 0 : digito) + "BR";
  };

  async function preparar({ quantidade = 1, entregar = true, cupom } = {}) {
    const ator = await loja.conta("administrador");
    const admin = await loja.navegador();
    await admin.entrar(ator);
    const compra = await loja.pedido({ quantidade, cupom });
    const cliente = compra.compra.navegador;
    await compra.compra.usuario.update({ emailVerificadoEm: new Date() });
    const caminhoPedido = "/pedidos/" + compra.pedido.id;
    const rota = caminhoPedido + "/pos-venda";
    const pagamento = loja.mp.registrar(await compra.abrir(), "approved");
    await compra.reconciliar().expect(200);
    if (entregar) {
      for (const situacao of ["preparando", "aguardando-envio", "enviado", "entregue"]) {
        await admin.enviar("patch", "/administracao" + caminhoPedido, {
          situacao, ...(situacao === "enviado" ? { rastreamento: codigoValido() } : {}),
        }).expect(200);
      }
    }
    const item = await loja.modelos.ItemPedido.findOne({ where: { pedidoId: compra.pedido.id } });
    const dados = (unidades = 1, alteracoes = {}) => ({
      tipo: "devolucao", motivo: "arrependimento",
      itens: [{ itemPedidoId: String(item.id), quantidade: unidades }],
      ...alteracoes,
    });
    const criar = (solicitacao, chave = novaChave()) =>
      cliente.enviar("post", rota, solicitacao).set("Idempotency-Key", chave);
    const mover = (id, situacao, corpo, chave = novaChave()) =>
      admin.enviar("post", "/administracao/pos-venda/" + id + "/movimentacoes", { situacao, ...corpo })
        .set("Idempotency-Key", chave);
    return { compra, cliente, admin, ator, item, caminhoPedido, rota, criar, mover, dados, pagamento };
  }

  async function aprovar(id, pedido) {
    await pedido.mover(id, "em-analise").expect(200);
    await pedido.mover(id, "aprovada", { justificativa: "Validada pela equipe." }).expect(200);
  }

  test("confere titularidade, elegibilidade, quantidade e repetição de solicitações concorrentes", async () => {
    const p = await preparar({ quantidade: 3 });
    const outro = await loja.navegador();
    await outro.entrar(await loja.conta());
    await outro.get(p.rota).expect(404);
    await (await loja.navegador()).get("/pos-venda").expect(401);
    await p.cliente.get("/administracao/pos-venda").expect(403);
    expect((await p.cliente.get("/pos-venda/pedidos-elegiveis?porPagina=1").expect(200)).body.itens)
      .toEqual([expect.objectContaining({ id: p.compra.pedido.id })]);
    expect((await p.cliente.get(p.rota).expect(200)).body.itens[0].quantidadeDisponivel).toBe(3);

    const mesmaChave = novaChave();
    const disputas = await Promise.all([
      p.criar(p.dados(1), mesmaChave),
      p.criar(p.dados(1), mesmaChave),
    ]);
    expect(disputas.map(({ status }) => status).sort()).toEqual([200, 201]);
    const concorrentes = await Promise.all([p.criar(p.dados(2)), p.criar(p.dados(2))]);
    expect(concorrentes.map(({ status }) => status).sort()).toEqual([201, 409]);
    const id = disputas.find(({ status }) => status === 201).body.id;
    await p.criar(p.dados(2), mesmaChave).expect(409);
    await outro.get("/pos-venda/" + id).expect(404);
    expect((await p.cliente.get(p.rota).expect(200)).body.itens).toEqual([]);

    const lista = await p.admin.get("/administracao/pos-venda?busca=" + p.compra.pedido.numero + "&porPagina=1&situacao=solicitada").expect(200);
    expect(lista.body).toMatchObject({ total: 2, porPagina: 1, resumo: { solicitada: 2 } });
    await p.mover(id, "recebida").expect(409);
    const cancelar = () => p.cliente.enviar("post", "/pos-venda/" + id + "/cancelamento").set("Idempotency-Key", chaveCancelamento);
    const chaveCancelamento = novaChave();
    await Promise.all([cancelar().expect(200), cancelar().expect(200)]);
    expect((await p.cliente.get("/pos-venda/" + id).expect(200)).body).toMatchObject({
      situacao: "cancelada", historico: [{ situacao: "solicitada" }, { situacao: "cancelada" }],
    });
    expect((await p.cliente.get(p.rota).expect(200)).body.itens[0].quantidadeDisponivel).toBe(1);
  });

  test("bloqueia motivos fora do prazo e pedidos sem entrega confirmada", async () => {
    const p = await preparar({ entregar: false });
    expect((await p.cliente.get(p.rota).expect(200)).body).toEqual({ motivos: [], itens: [] });
    await p.criar(p.dados()).expect(409);
    const antigo = await preparar();
    await loja.modelos.Envio.update({ entregueEm: new Date(Date.now() - 10 * 86400000), postadoEm: new Date(Date.now() - 12 * 86400000) }, {
      where: { pedidoId: antigo.compra.pedido.id },
    });
    await antigo.criar(antigo.dados()).expect(409);
    await antigo.criar(antigo.dados(1, { motivo: "defeito-oculto", descobertoEm: "2020-01-01" })).expect(409);
    await antigo.criar(antigo.dados(1, { motivo: "defeito-oculto", descobertoEm: new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()) })).expect(201);
  });

  test("reserva a substituição na aprovação, classifica peça na conferência e baixa no envio", async () => {
    const p = await preparar();
    const original = p.compra.compra.variacao;
    const substituta = await loja.modelos.VariacaoProduto.create({
      produtoId: original.produtoId, tamanho: "G", cor: "Preta", sku: "PV-" + novaChave(), estoque: 1, reservado: 0,
    });
    const troca = p.dados(1, {
      tipo: "troca", motivo: "defeito-aparente",
      itens: [{ itemPedidoId: String(p.item.id), quantidade: 1, variacaoSubstituicaoId: String(substituta.id) }],
    });
    const { body: solicitacao } = await p.criar(troca).expect(201);
    const { id } = solicitacao;
    expect((await substituta.reload()).reservado).toBe(0);
    await aprovar(id, p);
    expect((await substituta.reload()).reservado).toBe(1);
    const anterior = (await original.reload()).estoque;
    await p.mover(id, "aguardando-postagem", { instrucoes: "Entregue a mercadoria na agência indicada.", codigoPostagem: "AUT TESTE 123" }).expect(200);
    await p.mover(id, "em-transito", { codigoRastreamento }).expect(200);
    await p.mover(id, "recebida").expect(200);
    expect((await original.reload()).estoque).toBe(anterior);
    await p.mover(id, "em-conferencia").expect(200);
    const conferencia = { conferencia: [{ itemId: solicitacao.itens[0].id, quantidadeRevenda: 1 }] };
    const chave = novaChave();
    await p.mover(id, "aguardando-envio-substituicao", conferencia, chave).expect(200);
    await p.mover(id, "aguardando-envio-substituicao", conferencia, chave).expect(200);
    expect((await original.reload()).estoque).toBe(anterior + 1);
    await p.mover(id, "substituicao-enviada", { codigoSubstituicao: codigoValido() }).expect(200);
    expect((await substituta.reload()).estoque).toBe(0);
    expect(substituta.reservado).toBe(0);
    const { body: finalizada } = await p.mover(id, "concluida").expect(200);
    expect(finalizada.itens[0]).toMatchObject({ quantidadeRevenda: 1, substituicao: { tamanho: "G" } });
    expect(finalizada.historico.filter(({ situacao }) => situacao === "aguardando-envio-substituicao")).toHaveLength(1);
    expect(finalizada.historico.filter(({ situacao }) => situacao === "aprovada")[0].administrador).toBe(p.ator.nome);
    const [fila] = await loja.banco.query("SELECT tipo FROM fila_emails WHERE chave LIKE 'pos-venda-%:' || $id", {
      bind: { id },
    });
    expect(fila).toHaveLength(6);
    expect(transporteEmail.enviar).not.toHaveBeenCalled();
  });

  test("libera a substituição no cancelamento e conserva a trilha da decisão", async () => {
    const p = await preparar();
    const original = p.compra.compra.variacao;
    const substituta = await loja.modelos.VariacaoProduto.create({
      produtoId: original.produtoId, tamanho: "G", cor: "Preta", sku: "PV-" + novaChave(), estoque: 1, reservado: 0,
    });
    const dados = p.dados(1, {
      tipo: "troca", motivo: "defeito-aparente",
      itens: [{ itemPedidoId: String(p.item.id), quantidade: 1, variacaoSubstituicaoId: String(substituta.id) }],
    });
    const { body: solicitacao } = await p.criar(dados).expect(201);
    const { id } = solicitacao;
    await aprovar(id, p);
    expect((await substituta.reload()).reservado).toBe(1);
    await p.cliente.enviar("post", "/pos-venda/" + id + "/cancelamento").set("Idempotency-Key", novaChave()).expect(409);
    await p.mover(id, "cancelada").expect(422);
    const chave = novaChave();
    const motivo = { justificativa: "Cliente confirmou o cancelamento por telefone." };
    const resultados = await Promise.all([
      p.mover(id, "cancelada", motivo, chave).expect(200),
      p.mover(id, "cancelada", motivo, chave).expect(200),
    ]);
    expect((await substituta.reload()).reservado).toBe(0);
    expect(substituta.estoque).toBe(1);
    expect(resultados[0].body.historico.filter(({ situacao }) => situacao === "cancelada"))
      .toEqual([expect.objectContaining({ situacaoAnterior: "aprovada", administrador: p.ator.nome, ...motivo })]);
    await p.criar(dados).expect(201);
  });

  test.each([1, 2])("concilia reembolso de %i unidade(s) sem confiar na confirmação manual", async (unidades) => {
    const p = await preparar({ quantidade: 2, cupom: await loja.cupom({ descontoCentavos: 1333 }) });
    const { body: solicitacao } = await p.criar(p.dados(unidades)).expect(201);
    const { id, reembolsoCentavos } = solicitacao;
    if (unidades === 2) expect(reembolsoCentavos).toBe(p.compra.pedido.totalCentavos);
    if (unidades === 1) expect(reembolsoCentavos).toBeLessThan(p.compra.pedido.totalCentavos);

    await aprovar(id, p);
    await p.mover(id, "aguardando-reembolso").expect(403);
    loja.ambiente.pagamento.responsaveisEstorno.push(String(p.ator.id));
    const chave = novaChave();
    await Promise.all([
      p.mover(id, "aguardando-reembolso", {}, chave).expect(200),
      p.mover(id, "aguardando-reembolso", {}, chave).expect(200),
    ]);
    const reembolsoExternoId = novoId();
    await p.mover(id, "reembolsada", { reembolsoExternoId }).expect(409);
    expect((await p.cliente.get("/pos-venda/" + id).expect(200)).body.situacao).toBe("aguardando-reembolso");

    const chaveExterna = p.pagamento.id + ":" + reembolsoExternoId;
    const dadosRemotos = { id: reembolsoExternoId, payment_id: p.pagamento.id, amount: reembolsoCentavos / 100, status: "approved", date_created: new Date(Date.now() + 1000).toISOString() };
    loja.mp.reembolsos.set(chaveExterna, { ...dadosRemotos, amount: 0.01 });
    loja.mp.atualizar(p.pagamento, unidades === 2 ? "refunded" : "approved", {
      transaction_amount_refunded: reembolsoCentavos / 100,
    });
    await p.mover(id, "reembolsada", { reembolsoExternoId }).expect(409);
    loja.mp.reembolsos.set(chaveExterna, dadosRemotos);
    const confirmar = p.mover(id, "reembolsada", { reembolsoExternoId });
    const { body } = await confirmar.expect(200);
    expect(body).toMatchObject({
      id, situacao: "reembolsada", reembolsoExternoId, transicoes: ["aguardando-postagem"],
    });
    expect((await p.compra.registro()).situacao).toBe(unidades === 2 ? "estornado" : "estorno-parcial");
    await p.mover(id, "cancelada", { justificativa: "Não há mais cancelamento depois do estorno." }).expect(409);
    await p.mover(id, "aguardando-postagem", { instrucoes: "Poste na agência informada." }).expect(200);
    await p.mover(id, "recebida").expect(200);
    await p.mover(id, "em-conferencia").expect(200);
    const estoque = (await p.compra.compra.variacao.reload()).estoque;
    await p.mover(id, "concluida", { conferencia: [{ itemId: solicitacao.itens[0].id, quantidadeRevenda: unidades + 1 }] }).expect(422);
    const { body: concluida } = await p.mover(id, "concluida", {
      conferencia: [{ itemId: solicitacao.itens[0].id, quantidadeRevenda: 0 }],
    }).expect(200);
    expect(concluida.itens[0].quantidadeRevenda).toBe(0);
    expect((await p.compra.compra.variacao.reload()).estoque).toBe(estoque);
  });
});
