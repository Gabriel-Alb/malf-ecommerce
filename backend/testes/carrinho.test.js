const {
  executarIntegracao,
  prepararLoja,
  CARRINHO,
} = require("./apoio/carrinho");

executarIntegracao("Carrinho com PostgreSQL isolado", () => {
  const loja = prepararLoja();

  test("adiciona grade simples e colorida, combina repetições e ignora valores do navegador", async () => {
    const { variacao, escolha } = await loja.produto();
    const colorida = await loja.produto(
      {},
      { cor: "Preta", precoCentavos: 10001 },
    );
    const visitante = await loja.navegador();
    const primeira = await visitante
      .adicionar({
        ...escolha,
        quantidade: 2,
        preco: 0,
        subtotal: 1,
        desconto: 5000,
      })
      .expect(201);
    expect(primeira.headers["cache-control"]).toBe("no-store");
    expect(primeira.body).toMatchObject({
      quantidadeItens: 2,
      subtotalCentavos: 24000,
      descontoCentavos: 0,
      totalCentavos: 24000,
      itens: [
        {
          variacaoId: variacao.id,
          precoCentavos: 12000,
          disponivel: 4,
          tamanho: "M",
          cor: "Preta",
        },
      ],
    });
    const repetida = await visitante.adicionar(escolha).expect(201);
    expect(repetida.body.itens).toHaveLength(1);
    expect(repetida.body.itens[0]).toMatchObject({
      linhaId: primeira.body.itens[0].linhaId,
      quantidade: 3,
    });
    const segunda = await visitante.adicionar(colorida.escolha).expect(201);
    expect(segunda.body.itens[1]).toMatchObject({
      cor: "Preta",
      precoCentavos: 10001,
      variacaoId: colorida.variacao.id,
    });
    await variacao.reload();
    expect(variacao.reservado).toBe(1);
  });

  test("valida publicação, categoria, disponibilidade e vínculo da variação", async () => {
    const simples = await loja.produto();
    const varias = await loja.produto({}, { cor: "Preta" });
    const visitante = await loja.navegador();
    await visitante
      .adicionar({ ...varias.escolha, variacaoId: "999999999" })
      .expect(422);
    await visitante
      .adicionar({ ...varias.escolha, variacaoId: simples.variacao.id })
      .expect(422);
    await visitante.adicionar({ ...varias.escolha, tamanho: "P" }).expect(422);
    await visitante
      .adicionar({ ...varias.escolha, variacaoId: null })
      .expect(422);
    await visitante
      .adicionar({ ...varias.escolha, produtoId: "999999999" })
      .expect(404);
    await varias.produto.update({ publicado: false });
    await visitante.adicionar(varias.escolha).expect(409);
    await varias.produto.update({ publicado: true });
    await varias.categoria.update({ ativo: false });
    await visitante.adicionar(varias.escolha).expect(409);
    await varias.categoria.update({ ativo: true });
    await varias.variacao.update({ ativo: false });
    await visitante.adicionar(varias.escolha).expect(409);
    await varias.variacao.update({ ativo: true, estoque: 1 });
    await visitante.adicionar(varias.escolha).expect(409);
    expect((await visitante.get().expect(200)).body.itens).toEqual([]);
  });

  test("valida inteiros, saldo livre e atualiza, remove e esvazia as linhas", async () => {
    const { escolha } = await loja.produto();
    const visitante = await loja.navegador();
    for (const quantidade of [0, -1, 1.5, "1", 1000000])
      await visitante.adicionar({ ...escolha, quantidade }).expect(422);
    await visitante.adicionar({ ...escolha, quantidade: 5 }).expect(409);
    const { body } = await visitante.adicionar(escolha).expect(201);
    const rota = CARRINHO + "/itens/" + body.itens[0].linhaId;
    await visitante.enviar("patch", rota, { quantidade: 5 }).expect(409);
    const alterada = await visitante
      .enviar("patch", rota, { quantidade: 4, precoCentavos: 1 })
      .expect(200);
    expect(alterada.body).toMatchObject({
      quantidadeItens: 4,
      subtotalCentavos: 48000,
    });
    expect(
      (await visitante.enviar("delete", rota).expect(200)).body.itens,
    ).toEqual([]);
    await visitante.adicionar(escolha).expect(201);
    expect(
      (await visitante.enviar("delete", CARRINHO).expect(200)).body,
    ).toMatchObject({ itens: [], totalCentavos: 0, cupom: null });
  });

  test("isola visitantes, contas e logout e recupera o carrinho em outra sessão", async () => {
    const { escolha } = await loja.produto();
    const navegador = await loja.navegador();
    const outro = await loja.navegador();
    const titular = await loja.conta();
    const pessoa = await loja.conta();
    const adicao = await navegador.adicionar(escolha).expect(201);
    const rota = CARRINHO + "/itens/" + adicao.body.itens[0].linhaId;
    expect((await outro.get().expect(200)).body.itens).toEqual([]);
    await outro.enviar("delete", rota).expect(404);
    await outro.enviar("post", CARRINHO + "/sincronizacao").expect(401);
    await outro.agente
      .post("/api/v1" + CARRINHO + "/sincronizacao")
      .expect(401);
    const entrada = await navegador.entrar(titular);
    expect(entrada.body.sessao.id).toBe(titular.id);
    await navegador.agente
      .post("/api/v1" + CARRINHO + "/sincronizacao")
      .expect(403);
    expect((await navegador.get().expect(200)).body.sincronizacaoPendente).toBe(
      true,
    );
    const sincronizado = await navegador
      .enviar("post", CARRINHO + "/sincronizacao")
      .expect(200);
    const contaRota = CARRINHO + "/itens/" + sincronizado.body.itens[0].linhaId;
    await outro.entrar(pessoa);
    expect((await outro.get().expect(200)).body.itens).toEqual([]);
    await outro.enviar("patch", contaRota, { quantidade: 2 }).expect(404);
    await navegador.sair();
    expect((await navegador.get().expect(200)).body.itens).toEqual([]);
    const dispositivo = await loja.navegador();
    await dispositivo.entrar(titular);
    expect((await dispositivo.get().expect(200)).body.itens).toEqual(
      sincronizado.body.itens,
    );
  });

  test("mescla com saldo, revalida preço e descarta retiradas uma única vez em chamadas concorrentes", async () => {
    const { escolha, variacao } = await loja.produto();
    const retirada = await loja.produto();
    const conta = await loja.conta();
    const dispositivo = await loja.navegador();
    await dispositivo.entrar(conta);
    await dispositivo.adicionar({ ...escolha, quantidade: 3 }).expect(201);
    const visitante = await loja.navegador();
    await visitante.adicionar({ ...escolha, quantidade: 3 }).expect(201);
    await visitante.adicionar(retirada.escolha).expect(201);
    await retirada.produto.update({ ativo: false });
    await variacao.update({ precoCentavos: 9999 });
    await visitante.entrar(conta);
    const sincronizar = () =>
      visitante
        .enviar("post", CARRINHO + "/sincronizacao", {
          itens: [{ ...escolha, quantidade: 666 }],
        })
        .expect(200);
    const respostas = await Promise.all([
      sincronizar(),
      sincronizar(),
      sincronizar(),
    ]);
    for (const { body } of respostas) {
      expect(body.itens).toHaveLength(1);
      expect(body).toMatchObject({
        quantidadeItens: 4,
        subtotalCentavos: 39996,
      });
    }
    const alertas = respostas.filter(({ body }) =>
      body.avisos.some((aviso) => aviso.includes("ajustada")),
    );
    expect(alertas).toHaveLength(1);
    expect(alertas[0].body.avisos.join(" ")).toMatch(
      /removido.*preço|preço.*removido/,
    );
    expect((await sincronizar()).body).toMatchObject({
      quantidadeItens: 4,
      avisos: [],
    });
    expect((await visitante.get().expect(200)).body.sincronizacaoPendente).toBe(
      false,
    );

    // Um acréscimo posterior de saldo não pode revelar unidades duplicadas.
    await variacao.update({ estoque: 20 });
    expect((await sincronizar()).body.quantidadeItens).toBe(4);
  });

  test("mantém uma única consolidação mesmo quando há saldo para todos os reenvios", async () => {
    const { escolha } = await loja.produto({}, { estoque: 40 });
    const conta = await loja.conta();
    const existente = await loja.navegador();
    const visitante = await loja.navegador();
    await existente.entrar(conta);
    await existente.adicionar(escolha).expect(201);
    await visitante.adicionar({ ...escolha, quantidade: 2 }).expect(201);
    await visitante.entrar(conta);
    const sincronizar = () =>
      visitante.enviar("post", CARRINHO + "/sincronizacao").expect(200);
    const resultados = await Promise.all([
      sincronizar(),
      sincronizar(),
      sincronizar(),
    ]);
    expect(resultados.map(({ body }) => body.quantidadeItens)).toEqual([
      3, 3, 3,
    ]);
    expect((await sincronizar()).body.quantidadeItens).toBe(3);
  });

  test("revalida o saldo após edições concorrentes de estoque e permite corrigir a linha", async () => {
    const { escolha, produto, variacao } = await loja.produto();
    const visitante = await loja.navegador();
    const admin = await loja.navegador();
    await admin.entrar(await loja.conta("administrador"));
    const { body } = await visitante
      .adicionar({ ...escolha, quantidade: 3 })
      .expect(201);
    const rota = "/administracao/produtos/" + produto.id + "/estoque";
    const anterior = (await admin.get(rota).expect(200)).body;
    const respostas = await Promise.all(
      [1, 2].map((estoque) =>
        admin.enviar("put", rota, { ...anterior, estoque: { M: estoque } }),
      ),
    );
    expect(respostas.map(({ status }) => status).sort()).toEqual([200, 409]);
    const saldo = respostas.find(({ status }) => status === 200).body.estoque.M;
    const atualizado = await visitante.get().expect(200);
    expect(atualizado.body).toMatchObject({
      subtotalCentavos: 0,
      itens: [{ quantidade: 3, disponivel: saldo }],
    });
    const ajuste = await visitante
      .enviar("patch", CARRINHO + "/itens/" + body.itens[0].linhaId, {
        quantidade: saldo,
      })
      .expect(200);
    expect(ajuste.body.subtotalCentavos).toBe(12000 * saldo);
    expect((await variacao.reload()).reservado).toBe(1);
  });

  test("reprecifica e preserva a descrição de ofertas indisponíveis para remoção", async () => {
    const { escolha, produto, variacao } = await loja.produto();
    const visitante = await loja.navegador();
    await visitante.adicionar({ ...escolha, quantidade: 3 }).expect(201);
    await produto.update({ precoCentavos: 10001 });
    const alterado = await visitante.get().expect(200);
    expect(alterado.body.subtotalCentavos).toBe(30003);
    expect(alterado.body.avisos[0]).toMatch(/preço/);
    await variacao.update({ estoque: 2 });
    expect((await visitante.get().expect(200)).body).toMatchObject({
      subtotalCentavos: 0,
      itens: [{ disponivel: 1, quantidade: 3 }],
    });
    const admin = await loja.navegador();
    await admin.entrar(await loja.conta("administrador"));
    await admin
      .enviar("delete", "/administracao/produtos/" + produto.id)
      .expect(204);
    const { body } = await visitante.get().expect(200);
    expect(body).toMatchObject({
      totalCentavos: 0,
      itens: [{ disponivel: 0, produto: { nome: produto.nome, ativo: false } }],
    });
    await visitante
      .enviar("delete", CARRINHO + "/itens/" + body.itens[0].linhaId)
      .expect(200);
  });
});
