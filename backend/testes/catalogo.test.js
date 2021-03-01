const caminho = require("path");
const fs = require("fs").promises;
const { tmpdir } = require("os");
const { randomBytes } = require("crypto");
const bcrypt = require("bcrypt");
const sharp = require("sharp");
const requisitar = require("supertest");
const criarAplicacao = require("../src/aplicacao");
const { lerAmbiente } = require("../src/configuracoes/ambiente");
const { conectarBanco } = require("../src/configuracoes/banco");
const { ArmazenamentoSessoes } = require("../src/configuracoes/sessao");
const { criarServicoImagens } = require("../src/servicos/imagens");
const definirModelos = require("../src/modelos/indice");

const integrar =
  process.env.BANCO_TESTE_EXECUTAR === "true" ? describe : describe.skip;

integrar("Catálogo REST com PostgreSQL isolado", () => {
  const prefixo = "/api/v1";
  const sufixo = randomBytes(6).toString("hex");
  const categoria = "catalogo-" + sufixo;
  const ambiente = lerAmbiente({
    AMBIENTE: "teste",
    SESSAO_SEGREDO: randomBytes(32).toString("hex"),
  });
  const senha = randomBytes(24).toString("hex");
  let banco,
    modelos,
    aplicacao,
    administrador,
    cliente,
    ator,
    foto,
    fotoPng,
    fotoWebp;
  let numero = 0;

  async function autenticar(perfil) {
    const conta = await modelos.Usuario.create({
      nome: "Conta de teste",
      email: perfil + "-" + sufixo + "@example.test",
      senhaHash: await bcrypt.hash(senha, 4),
      perfil,
      emailVerificadoEm: new Date(),
    });
    const agente = requisitar.agent(aplicacao);
    const { body: inicial } = await agente
      .get(prefixo + "/autenticacao/csrf")
      .expect(200);
    await agente
      .post(prefixo + "/autenticacao/entrar")
      .set("Origin", ambiente.urlFrontend)
      .set("X-CSRF-Token", inicial.csrf)
      .send({ email: conta.email, senha })
      .expect(200);
    const { body } = await agente
      .get(prefixo + "/autenticacao/csrf")
      .expect(200);
    return { agente, csrf: body.csrf, id: conta.id };
  }

  function mutar(metodo, rota, dados, sessao = administrador) {
    const chamada = sessao.agente[metodo](prefixo + "/administracao" + rota)
      .set("Origin", ambiente.urlFrontend)
      .set("X-CSRF-Token", sessao.csrf);
    return dados === undefined ? chamada : chamada.send(dados);
  }

  function entrada(campos = {}) {
    numero += 1;
    return {
      nome: "Camiseta de teste " + sufixo,
      sku: "QA-" + sufixo + "-" + numero,
      categoria,
      cor: "Branco",
      descricao: "Registro temporário do teste de catálogo.",
      caracteristicas: ["Algodão"],
      preco: 139,
      imagem: foto,
      estoque: { P: 2, M: 5 },
      ...campos,
    };
  }

  async function criar(campos) {
    const { body } = await mutar("post", "/produtos", entrada(campos)).expect(
      201,
    );
    return body;
  }

  beforeAll(async () => {
    ambiente.diretorioImagens = await fs.mkdtemp(
      caminho.join(tmpdir(), "malf-catalogo-"),
    );
    banco = conectarBanco("teste");
    modelos = definirModelos(banco);
    aplicacao = criarAplicacao({
      ambiente,
      banco,
      armazenamentoSessao: new ArmazenamentoSessoes(
        banco,
        ambiente.duracaoSessao,
      ),
    });
    administrador = await autenticar("administrador");
    cliente = await autenticar("cliente");
    ator = administrador.id;
    await mutar("post", "/categorias", {
      id: categoria,
      rotulo: "Categoria " + sufixo,
    }).expect(201);
    const fonte = sharp({
      create: { width: 4, height: 4, channels: 3, background: "#eeeeee" },
    });
    const [jpeg, png, webp] = await Promise.all([
      fonte.clone().jpeg().toBuffer(),
      fonte.clone().png().toBuffer(),
      fonte.clone().webp().toBuffer(),
    ]);
    foto = "data:image/jpeg;base64," + jpeg.toString("base64");
    fotoPng = "data:image/png;base64," + png.toString("base64");
    fotoWebp = "data:image/webp;base64," + webp.toString("base64");
  });

  afterAll(async () => {
    try {
      if (administrador)
        await modelos.Usuario.destroy({ where: { id: administrador.id } });
      if (cliente) await modelos.Usuario.destroy({ where: { id: cliente.id } });
    } finally {
      if (banco) await banco.close();
    }
    if (ambiente.diretorioImagens)
      await fs.rmdir(ambiente.diretorioImagens, { recursive: true });
  });

  test("cadastra produto, persiste imagens ordenadas, converte preços e audita edição e exclusão lógica", async () => {
    const produto = await criar({
      imagens: [fotoPng, fotoWebp],
      preco: 129.99,
      precoOriginal: 139,
      destaque: true,
    });
    expect(produto).toMatchObject({
      preco: 129.99,
      precoOriginal: 139,
      estoque: { M: 5, P: 2 },
      publicado: true,
    });
    expect(produto.imagem).toMatch(
      /^\/api\/v1\/imagens-produtos\/[a-f0-9]{48}\.jpg$/,
    );
    const arquivo = await requisitar(aplicacao)
      .get(produto.imagem)
      .expect(200)
      .expect("Content-Type", /image\/jpeg/);
    expect(await sharp(arquivo.body).metadata()).toMatchObject({
      width: 4,
      height: 4,
    });
    const publico = await requisitar(aplicacao)
      .get(prefixo + "/produtos/" + produto.id)
      .expect(200);
    expect(publico.body).not.toHaveProperty("estoqueVersao");
    expect(publico.body).not.toHaveProperty("unidadesVendidas");

    const { body: editado } = await mutar("put", "/produtos/" + produto.id, {
      ...produto,
      preco: 0,
      imagem: produto.imagens[1],
      imagens: [produto.imagens[0]],
    }).expect(200);
    expect(editado).toMatchObject({
      preco: 0,
      imagem: produto.imagens[1],
      imagens: [produto.imagens[0]],
    });
    await requisitar(aplicacao).get(produto.imagem).expect(404);
    await expect(
      fs.stat(
        caminho.join(
          ambiente.diretorioImagens,
          caminho.basename(produto.imagem),
        ),
      ),
    ).rejects.toMatchObject({ code: "ENOENT" });
    await mutar("delete", "/produtos/" + produto.id).expect(204);
    await requisitar(aplicacao)
      .get(prefixo + "/produtos/" + produto.id)
      .expect(404);
    await administrador.agente
      .get(prefixo + "/administracao/produtos/" + produto.id)
      .expect(404);
    expect(await modelos.Produto.findByPk(produto.id)).toMatchObject({
      ativo: false,
      publicado: false,
      excluidoEm: expect.any(Date),
    });
    expect(
      await modelos.VariacaoProduto.count({ where: { produtoId: produto.id } }),
    ).toBe(2);
    expect(
      await modelos.RegistroAuditoria.count({
        where: {
          usuarioId: ator,
          tipoRecurso: "produto",
          recursoId: produto.id,
        },
      }),
    ).toBe(3);
  });

  test("rejeita cadastro inválido, preços inválidos, estoque inválido, SKU e combinações duplicados", async () => {
    for (const [dados, campo] of [
      [{ nome: " " }, "nome"],
      [{ categoria: "nao-cadastrada" }, "categoria"],
      [{ preco: -1 }, "preco"],
      [{ preco: 1.001 }, "preco"],
      [{ preco: 21474836.48 }, "preco"],
      [{ precoOriginal: 139 }, "precoOriginal"],
      [{ estoque: { M: -1 } }, "estoque-M"],
      [{ estoque: { M: 1.5 } }, "estoque-M"],
      [{ estoque: { M: "3" } }, "estoque-M"],
      [{ estoque: { M: 1000000 } }, "estoque-M"],
      [
        {
          estoque: {},
          variacoes: [
            { tamanho: "M", cor: "Preto", estoque: 0 },
            { tamanho: "M", cor: "preto", estoque: 1 },
          ],
        },
        "variacoes",
      ],
    ]) {
      const { body } = await mutar("post", "/produtos", entrada(dados)).expect(
        422,
      );
      expect(body.erro.campos).toHaveProperty(campo);
    }
    const existente = await criar();
    await mutar(
      "post",
      "/produtos",
      entrada({ sku: existente.sku.toLowerCase() }),
    ).expect(422);
    const sku = "VAR-" + sufixo;
    await criar({
      estoque: {},
      variacoes: [{ tamanho: "M", cor: "Branco", estoque: 2, sku }],
    });
    await mutar(
      "post",
      "/produtos",
      entrada({
        estoque: {},
        variacoes: [{ tamanho: "P", cor: "Preto", estoque: 3, sku }],
      }),
    ).expect(422);
  });

  test("oculta rascunhos e inativos e mantém produtos esgotados visíveis sem filtro de disponibilidade", async () => {
    const rascunho = await criar({ publicado: false, estoque: { P: 0 } });
    const rota = "/produtos/" + rascunho.id;
    await requisitar(aplicacao)
      .get(prefixo + rota)
      .expect(404);
    await requisitar(aplicacao).get(rascunho.imagem).expect(404);
    await administrador.agente.get(rascunho.imagem).expect(200);
    const { body: publicado } = await mutar("put", rota, {
      ...rascunho,
      publicado: true,
    }).expect(200);
    const { body: detalhe } = await requisitar(aplicacao)
      .get(prefixo + rota)
      .expect(200);
    expect(detalhe.disponivel).toBe(false);
    const { body } = await requisitar(aplicacao)
      .get(prefixo + "/produtos")
      .query({ disponivel: false, categoria })
      .expect(200);
    expect(body.itens.map(({ id }) => id)).toContain(rascunho.id);
    await mutar("put", rota, { ...publicado, ativo: false }).expect(200);
    await requisitar(aplicacao)
      .get(prefixo + rota)
      .expect(404);
    await administrador.agente
      .get(prefixo + "/administracao" + rota)
      .expect(200);
    await mutar("put", rota, { ...publicado, ativo: true }).expect(200);
    await requisitar(aplicacao)
      .get(prefixo + rota)
      .expect(200);
  });

  test("pesquisa por nome, combina filtros na mesma variação e pagina em ordem estável", async () => {
    const busca = "Filtro " + sufixo;
    const [primeiro, segundo] = await Promise.all([
      criar({
        nome: busca + " A",
        preco: 80,
        estoque: {},
        variacoes: [
          { tamanho: "M", cor: "Branco", estoque: 0 },
          { tamanho: "P", cor: "Preto", estoque: 4 },
        ],
      }),
      criar({
        nome: busca + " B",
        preco: 50,
        estoque: {},
        variacoes: [
          { tamanho: "M", cor: "Branco", estoque: 3 },
          { tamanho: "P", cor: "Preto", estoque: 4, ativo: false },
        ],
      }),
    ]);
    const rota = prefixo + "/produtos";
    const selecionar = (filtros) =>
      requisitar(aplicacao)
        .get(rota)
        .query({ categoria, busca: busca.toUpperCase(), ...filtros })
        .expect(200);
    const { body } = await selecionar({
      cor: "branco",
      tamanho: "M",
      disponivel: true,
    });
    expect(body.itens.map(({ id }) => id)).toEqual([segundo.id]);
    expect(body.itens[0].variacoes).toHaveLength(1);
    expect(body.itens[0].variacoes[0]).not.toHaveProperty("sku");
    expect(body.itens[0].variacoes[0]).not.toHaveProperty("reservado");
    const { body: primeira } = await selecionar({
      ordem: "decrescente",
      pagina: 1,
      porPagina: 1,
    });
    const { body: segunda } = await selecionar({
      ordem: "decrescente",
      pagina: 2,
      porPagina: 1,
    });
    const { body: vazia } = await selecionar({
      ordem: "decrescente",
      pagina: 3,
      porPagina: 1,
    });
    expect(primeira).toMatchObject({ total: 2, itens: [{ id: primeiro.id }] });
    expect(segunda).toMatchObject({ total: 2, itens: [{ id: segundo.id }] });
    expect(vazia).toEqual({ pagina: 3, porPagina: 1, total: 2, itens: [] });
    await requisitar(aplicacao).get(rota).query({ porPagina: 51 }).expect(400);
    const { body: paginaAdmin } = await administrador.agente
      .get(prefixo + "/administracao/produtos")
      .query({ busca: segundo.sku.toLowerCase(), disponibilidade: "baixo" })
      .expect(200);
    expect(paginaAdmin).toMatchObject({
      total: 1,
      pagina: 1,
      porPagina: 20,
      itens: [{ id: segundo.id }],
    });
  });

  test("valida nomes duplicados, status e relações de categorias", async () => {
    const id = "relacao-" + sufixo;
    const rotulo = "Relação " + sufixo;
    await mutar("post", "/categorias", { id, rotulo }).expect(201);
    const duplicada = await mutar("post", "/categorias", {
      id: "duplicada-" + sufixo,
      rotulo: rotulo.toUpperCase(),
    }).expect(422);
    expect(duplicada.body.erro.campos).toHaveProperty("rotulo");
    const produto = await criar({ categoria: id });
    await mutar("delete", "/categorias/" + id).expect(409);
    await mutar("put", "/categorias/" + id, {
      id,
      rotulo,
      ativo: false,
    }).expect(200);
    await requisitar(aplicacao)
      .get(prefixo + "/produtos/" + produto.id)
      .expect(404);
    const { body: publicas } = await requisitar(aplicacao)
      .get(prefixo + "/categorias")
      .expect(200);
    expect(publicas.map((item) => item.id)).not.toContain(id);
    const { body: categoriaAdmin } = await administrador.agente
      .get(prefixo + "/administracao/categorias/" + id)
      .expect(200);
    expect(categoriaAdmin).toMatchObject({ id, ativo: false });
    const renovado = "renomeada-" + sufixo;
    await mutar("put", "/categorias/" + id, {
      id: renovado,
      rotulo,
      ativo: true,
    }).expect(200);
    await requisitar(aplicacao)
      .get(prefixo + "/produtos/" + produto.id)
      .expect(200);
    expect(await modelos.Produto.findByPk(produto.id)).toMatchObject({
      categoriaId: renovado,
    });
    await mutar("delete", "/produtos/" + produto.id).expect(204);
    await mutar("delete", "/categorias/" + renovado).expect(409);
  });

  test("serializa duas atualizações de estoque e preserva reservas e integridade de variações", async () => {
    const produto = await criar({
      estoque: {},
      variacoes: [{ cor: "Branco", tamanho: "M", estoque: 5 }],
    });
    const outra = await criar({
      estoque: {},
      variacoes: [{ cor: "Preto", tamanho: "M", estoque: 4 }],
    });
    const rota = "/produtos/" + produto.id + "/estoque";
    const variacao = produto.variacoes[0];
    await banco.transaction(async (transaction) => {
      await modelos.Produto.increment("estoqueVersao", {
        where: { id: produto.id },
        transaction,
      });
      await modelos.VariacaoProduto.update(
        { reservado: 2 },
        { where: { id: variacao.id }, transaction },
      );
    });
    const { body: inicial } = await administrador.agente
      .get(prefixo + "/administracao" + rota)
      .expect(200);
    expect(inicial.variacoes[0]).toMatchObject({
      estoque: 3,
      estoqueFisico: 5,
      reservado: 2,
    });
    await mutar("put", rota, { ...inicial, variacoes: [] }).expect(409);
    await mutar("put", rota, { ...inicial, variacoes: outra.variacoes }).expect(
      422,
    );

    const tentativas = await Promise.all(
      [0, 1].map((estoque) =>
        mutar("put", rota, {
          ...inicial,
          variacoes: [{ ...variacao, estoque, reservado: 0 }],
        }),
      ),
    );
    expect(tentativas.map(({ status }) => status).sort()).toEqual([200, 409]);
    const vitoriosa = tentativas.find(({ status }) => status === 200).body;
    expect(vitoriosa).toMatchObject({
      versao: inicial.versao + 1,
      variacoes: [{ reservado: 2 }],
    });
    const final = await modelos.VariacaoProduto.findByPk(variacao.id);
    expect(final.estoque).toBe(vitoriosa.variacoes[0].estoque + 2);
    await mutar("put", "/produtos/" + produto.id, {
      ...produto,
      preco: 150,
    }).expect(409);
    expect(
      await modelos.RegistroAuditoria.count({
        where: { recursoId: produto.id, acao: "estoque-atualizado" },
      }),
    ).toBe(1);
  });

  test("rejeita conteúdo falso e travessia de diretórios e recolhe imagens órfãs", async () => {
    const falso =
      "data:image/jpeg;base64," +
      Buffer.from([255, 216, 255, 0, 255, 217]).toString("base64");
    for (const imagem of [
      falso,
      fotoPng.replace("image/png", "image/jpeg"),
      "/%2e%2e/arquivo.jpg",
      "//exemplo.test/foto.jpg",
    ]) {
      const { body } = await mutar(
        "post",
        "/produtos",
        entrada({ imagem }),
      ).expect(422);
      expect(body.erro.campos).toHaveProperty("imagens");
    }
    await requisitar(aplicacao)
      .get(prefixo + "/imagens-produtos/%2e%2e%2farquivo.jpg")
      .expect(404);
    const produto = await criar();
    await mutar(
      "post",
      "/produtos",
      entrada({ imagem: produto.imagem }),
    ).expect(422);
    const orfao = caminho.join(
      ambiente.diretorioImagens,
      "a".repeat(48) + ".jpg",
    );
    await fs.writeFile(orfao, "arquivo órfão");
    await criarServicoImagens(banco, ambiente).limparOrfaos();
    await expect(fs.stat(orfao)).rejects.toMatchObject({ code: "ENOENT" });
    await requisitar(aplicacao).get(produto.imagem).expect(200);
  });

  test("autoriza administrador e rejeita visitante, cliente e gravação sem CSRF", async () => {
    const rota = prefixo + "/administracao/produtos";
    await requisitar(aplicacao).get(rota).expect(401);
    await cliente.agente.get(rota).expect(403);
    await mutar("post", "/produtos", entrada(), cliente).expect(403);
    await administrador.agente
      .post(rota)
      .set("Origin", ambiente.urlFrontend)
      .send(entrada())
      .expect(403);
    await administrador.agente.get(rota).expect(200);
    const { body } = await administrador.agente
      .get(prefixo + "/administracao/painel")
      .expect(200);
    expect(body.indicadores.produtos).toBeGreaterThan(0);
    expect(body.indicadores.unidadesEstoque).toBeGreaterThan(0);
  });
});
