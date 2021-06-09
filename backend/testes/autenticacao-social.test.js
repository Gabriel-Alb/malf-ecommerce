const { randomBytes, createHash } = require("crypto");
const { executarIntegracao, prepararLoja, API } = require("./apoio/carrinho");
const { fornecedor, jwk, chaveApplePem } = require("./apoio/provedores-sociais");

const base = "/autenticacao";
const externo = "https://loja.malf.example/#/autenticacao/retorno";
const seguro = (requisicao) => requisicao.set("X-Forwarded-Proto", "https");
const chave = () => randomBytes(20).toString("hex");
const email = () => chave() + "@gmail.com";
const cookie = (resposta) => resposta.headers["set-cookie"][0].split(";")[0];

executarIntegracao("Autenticação social com sessões e desafios no PostgreSQL", () => {
  const codigos = new Map();
  const trocas = jest.fn(async (endereco, parametros) => {
    if (!parametros) return { keys: [jwk] };
    const codigo = parametros.get("code");
    const dados = codigos.get(codigo);
    if (dados?.indisponivel) throw new Error("Fornecedor fora do ar");
    if (!dados) throw new Error("Código já usado");
    codigos.delete(codigo);
    if (dados.provedor === "google") {
      const verificador = parametros.get("code_verifier");
      const pkce = createHash("sha256").update(verificador).digest("base64")
        .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
      expect(pkce).toBe(dados.pkce);
    }
    return { id_token: fornecedor(dados.campos).token };
  });

  const loja = prepararLoja({
    configuracao: {
      URL_FRONTEND: "https://loja.malf.example",
      URL_BACKEND: "https://api.malf.example",
      PROXY_LOCAL: "true",
      GOOGLE_AUTENTICACAO_ATIVA: "true",
      GOOGLE_CLIENTE_ID: "google-teste",
      GOOGLE_CLIENTE_SEGREDO: "segredo-teste",
      APPLE_AUTENTICACAO_ATIVA: "true",
      APPLE_CLIENTE_ID: "apple-teste",
      APPLE_EQUIPE_ID: "EQUIPE",
      APPLE_CHAVE_ID: "CHAVE",
      APPLE_CHAVE_PRIVADA: chaveApplePem,
    },
    provedores: { transporteSocial: trocas },
  });

  function registrar(endereco, dados, provedor = "google") {
    const url = new URL(endereco);
    const codigo = chave();
    codigos.set(codigo, {
      provedor, indisponivel: dados.indisponivel, pkce: url.searchParams.get("code_challenge"),
      campos: {
        nonce: url.searchParams.get("nonce"),
        ...(provedor === "apple" ? { iss: "https://appleid.apple.com", aud: "apple-teste" } : {}),
        ...dados,
      },
    });
    return { state: url.searchParams.get("state"), code: codigo };
  }

  async function iniciar(nav, provedor, atual) {
    const req = seguro(nav.get(base + "/" + provedor + "/inicio"));
    if (atual) req.set("Cookie", atual);
    return req.expect(303);
  }

  async function sessao(nav, atual) {
    const resposta = await seguro(nav.get(base + "/sessao")).set("Cookie", atual).expect(200);
    return resposta.body.sessao;
  }

  function concluirGoogle(nav, atual, dados) {
    return seguro(nav.get(base + "/google/retorno")).set("Cookie", atual).query(dados);
  }

  function alterar(nav, caminho, atual, csrf) {
    return seguro(nav.agente.post(API + caminho)).set("Cookie", atual)
      .set("Origin", loja.ambiente.urlFrontend).set("X-CSRF-Token", csrf);
  }

  test("cadastra, regenera a sessão, sincroniza o carrinho visitante, sai e entra pelo sujeito", async () => {
    const navegador = await loja.navegador();
    expect((await navegador.get(base + "/provedores")).body.provedores).toEqual(["google", "apple"]);
    const inicio = await iniciar(navegador, "google");
    const anterior = cookie(inicio);
    const { body: { csrf } } = await seguro(navegador.get(base + "/csrf")).set("Cookie", anterior);
    const oferta = await loja.produto();
    await alterar(navegador, "/carrinho/itens", anterior, csrf)
      .send({ ...oferta.escolha, quantidade: 2 }).expect(201);

    const sujeito = chave();
    const dados = registrar(inicio.headers.location, { sub: sujeito, email: email() });
    const retorno = await concluirGoogle(navegador, anterior, dados).expect(303).expect("Location", externo);
    const atual = cookie(retorno);
    expect(atual).not.toBe(anterior);
    expect(await sessao(navegador, anterior)).toBeNull();
    const identidade = await sessao(navegador, atual);
    expect(identidade).toMatchObject({ perfil: "cliente", emailVerificado: true });
    const { body: { csrf: renovado } } = await seguro(navegador.get(base + "/csrf")).set("Cookie", atual);
    const cesta = await alterar(navegador, "/carrinho/sincronizacao", atual, renovado).expect(200);
    expect(cesta.body.itens).toEqual([expect.objectContaining({ quantidade: 2 })]);
    await alterar(navegador, base + "/sair", atual, renovado).expect(204);
    expect(await sessao(navegador, atual)).toBeNull();

    const reinicio = await iniciar(navegador, "google");
    const fim = await concluirGoogle(navegador, cookie(reinicio),
      registrar(reinicio.headers.location, { sub: sujeito, email: undefined })).expect(303);
    expect(await sessao(navegador, cookie(fim))).toEqual(identidade);
  });

  test("exige a senha local para vincular e recusa apropriação por coincidência de e-mail", async () => {
    const cliente = await loja.conta();
    const navegador = await loja.navegador();
    const inicio = await iniciar(navegador, "google");
    const sujeito = chave();
    const dados = { sub: sujeito, email: cliente.email };
    await concluirGoogle(navegador, cookie(inicio), registrar(inicio.headers.location, dados))
      .expect(303).expect("Location", externo + "?erro=vinculo");
    expect(await sessao(navegador, cookie(inicio))).toBeNull();

    const anterior = cookie(inicio);
    const { body: { csrf } } = await seguro(navegador.get(base + "/csrf")).set("Cookie", anterior);
    const acesso = await alterar(navegador, base + "/entrar", anterior, csrf)
      .send({ email: cliente.email, senha: loja.senha }).expect(200);
    const atual = cookie(acesso);
    const desafio = (await seguro(navegador.get(base + "/csrf")).set("Cookie", atual)).body.csrf;

    await alterar(navegador, base + "/google/vinculo", atual, desafio).send({ senha: "incorreta" }).expect(401);
    await alterar(navegador, base + "/google/vinculo", atual, "incorreto").send({ senha: loja.senha }).expect(403);
    const inicioVinculo = await alterar(navegador, base + "/google/vinculo", atual, desafio)
      .send({ senha: loja.senha }).expect(200);
    const retorno = await concluirGoogle(navegador, atual, registrar(inicioVinculo.body.endereco, dados))
      .expect(303).expect("Location", externo + "?vinculada=1");
    const vinculos = await seguro(navegador.get(base + "/identidades")).set("Cookie", cookie(retorno)).expect(200);
    expect(vinculos.body).toEqual({ vinculados: ["google"], podeVincular: true });
    expect(await loja.modelos.IdentidadeSocial.count({ where: { usuarioId: cliente.id } })).toBe(1);
  });

  test("exige o navegador original, consome o desafio antes da troca e bloqueia reuso concorrente", async () => {
    const navegador = await loja.navegador();
    const inicio = await iniciar(navegador, "google");
    const intruso = await iniciar(navegador, "google");
    const dados = registrar(inicio.headers.location, { sub: chave(), email: email() });
    await concluirGoogle(navegador, cookie(intruso), dados)
      .expect(303).expect("Location", externo + "?erro=autenticacao");
    const resultados = await Promise.all([1, 2].map(() =>
      concluirGoogle(navegador, cookie(inicio), dados).expect(303)));
    expect(resultados.map((resposta) => resposta.headers.location).sort())
      .toEqual([externo, externo + "?erro=autenticacao"]);
    expect(trocas.mock.calls.filter(([, params]) => params?.get("code") === dados.code)).toHaveLength(1);
  });

  test("conclui form_post da Apple sem cookie no POST e conserva nome e e-mail nas próximas autorizações", async () => {
    const navegador = await loja.navegador();
    const sujeito = chave();
    const relay = chave() + "@privaterelay.appleid.com";
    async function confirmar(campos, user) {
      const inicio = await iniciar(navegador, "apple");
      const dados = registrar(inicio.headers.location, { sub: sujeito, ...campos }, "apple");
      const estrangeiro = require("supertest")(loja.app);
      const ponte = await seguro(estrangeiro.post(API + base + "/apple/retorno"))
        .type("form").set("Origin", "https://appleid.apple.com").send({ ...dados, ...(user ? { user } : {}) })
        .expect(303);
      const retorno = new URL(ponte.headers.location);
      expect(retorno.search).toMatch(/^\?retorno=[a-f0-9]{64}$/);
      await seguro(estrangeiro.get(retorno.pathname + retorno.search))
        .expect(303).expect("Location", externo + "?erro=autenticacao");
      const fim = await seguro(estrangeiro.get(retorno.pathname + retorno.search))
        .set("Cookie", cookie(inicio)).expect(303).expect("Location", externo);
      return sessao(navegador, cookie(fim));
    }
    const conta = await confirmar({ email: relay, email_verified: "true" },
      JSON.stringify({ name: { firstName: "Ana", lastName: "MALF" }, email: "ignorado@example.test" }));
    expect(conta).toMatchObject({ nome: "Ana MALF", email: relay, emailVerificado: true });
    expect(await confirmar({ email: undefined })).toEqual(conta);
  });

  test("retorna mensagens separadas para cancelamento e indisponibilidade", async () => {
    const navegador = await loja.navegador();
    const inicio = await iniciar(navegador, "google");
    const estado = new URL(inicio.headers.location).searchParams.get("state");
    await concluirGoogle(navegador, cookie(inicio), { state: estado, error: "access_denied" })
      .expect(303).expect("Location", externo + "?erro=cancelada");
    const novamente = await iniciar(navegador, "google");
    await concluirGoogle(navegador, cookie(novamente), registrar(novamente.headers.location, { indisponivel: true }))
      .expect(303).expect("Location", externo + "?erro=indisponivel");
  });
});
