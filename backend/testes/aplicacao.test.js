const { randomBytes } = require("crypto");
const { MemoryStore } = require("express-session");
const requisitar = require("supertest");
const criarAplicacao = require("../src/aplicacao");
const { lerAmbiente } = require("../src/configuracoes/ambiente");
const { configuracaoBanco } = require("../src/configuracoes/banco");
const bcrypt = require("bcrypt");

const BASE = "/api/v1/autenticacao";
const ORIGEM = "http://localhost:8080";
const SEGREDO = randomBytes(32).toString("hex");

function montar(configuracao = {}, armazenamentoSessao = new MemoryStore()) {
  const ambiente = lerAmbiente({
    AMBIENTE: "teste",
    SESSAO_SEGREDO: SEGREDO,
    ...configuracao,
  });
  return criarAplicacao({ ambiente, armazenamentoSessao });
}

test("responde à verificação sem consultar ou criar sessão", async () => {
  const armazenamento = new MemoryStore();
  const leitura = jest.spyOn(armazenamento, "get");
  const resposta = await requisitar(montar({}, armazenamento))
    .get("/api/saude")
    .expect(200);
  expect(resposta.body).toEqual({ estado: "ok" });
  expect(resposta.headers["set-cookie"]).toBeUndefined();
  expect(resposta.headers["x-powered-by"]).toBeUndefined();
  expect(resposta.headers["x-content-type-options"]).toBe("nosniff");
  expect(leitura).not.toHaveBeenCalled();
});

test("retorna sessão anônima sem persistir cookie e preserva o desafio no mesmo navegador", async () => {
  const navegador = requisitar.agent(montar());
  const consulta = await navegador.get(BASE + "/sessao").expect(200);
  expect(consulta.body).toEqual({ sessao: null });
  expect(consulta.headers["cache-control"]).toBe("no-store");
  expect(consulta.headers["set-cookie"]).toBeUndefined();

  const desafio = await navegador.get(BASE + "/csrf").expect(200);
  expect(desafio.body.csrf).toMatch(/^[a-f0-9]{64}$/);
  expect(desafio.headers["cache-control"]).toBe("no-store");
  expect(desafio.headers["set-cookie"][0]).toMatch(
    /Path=\/api\/v1;.*HttpOnly; SameSite=Lax/,
  );
  expect((await navegador.get(BASE + "/csrf").expect(200)).body).toEqual(
    desafio.body,
  );
});

test("emite cookie Secure por TLS no proxy local configurado", async () => {
  const aplicacao = montar({
    URL_BACKEND: "https://api.malf.example",
    PROXY_LOCAL: "true",
  });
  const resposta = await requisitar(aplicacao)
    .get(BASE + "/csrf")
    .set("X-Forwarded-Proto", "https")
    .expect(200);
  expect(resposta.headers["set-cookie"][0]).toContain(
    "HttpOnly; Secure; SameSite=Lax",
  );
  const http = await requisitar(aplicacao)
    .get(BASE + "/csrf")
    .expect(200);
  expect(http.headers["set-cookie"]).toBeUndefined();
});

test("autoriza somente origens explícitas no preflight com credenciais", async () => {
  const aplicacao = requisitar(montar());
  const pedido = (origem) =>
    aplicacao
      .options(BASE + "/entrar")
      .set("Origin", origem)
      .set("Access-Control-Request-Method", "POST");
  const permitida = await pedido(ORIGEM).expect(204);
  expect(permitida.headers["access-control-allow-origin"]).toBe(ORIGEM);
  expect(permitida.headers["access-control-allow-credentials"]).toBe("true");
  expect(permitida.headers["access-control-allow-headers"]).toBe(
    "Content-Type,X-CSRF-Token,Idempotency-Key",
  );
  const outra = await pedido("https://outra.example");
  expect(outra.headers["access-control-allow-origin"]).toBeUndefined();
});

test("protege mutações por origem e token vinculado à sessão", async () => {
  const aplicacao = montar();
  const navegador = requisitar.agent(aplicacao);
  const {
    body: { csrf },
  } = await navegador.get(BASE + "/csrf").expect(200);
  const mutacao = (agente) => agente.post(BASE + "/pendente");
  for (const resposta of [
    await mutacao(navegador).set("Origin", ORIGEM).expect(403),
    await mutacao(navegador)
      .set("Origin", "https://outra.example")
      .set("X-CSRF-Token", csrf)
      .expect(403),
    await mutacao(requisitar(aplicacao))
      .set("Origin", ORIGEM)
      .set("X-CSRF-Token", csrf)
      .expect(403),
  ]) {
    expect(resposta.body.erro.codigo).toBe("csrf-invalido");
  }
  await mutacao(navegador)
    .set("Origin", ORIGEM)
    .set("X-CSRF-Token", csrf)
    .expect(404);
});

test("normaliza o erro de JSON e oculta o conteúdo recebido", async () => {
  const navegador = requisitar.agent(montar());
  const {
    body: { csrf },
  } = await navegador.get(BASE + "/csrf").expect(200);
  const resposta = await navegador
    .post(BASE + "/pendente")
    .set("Origin", ORIGEM)
    .set("X-CSRF-Token", csrf)
    .type("json")
    .send('{"dado":"conteudoPrivado"')
    .expect(400);
  expect(resposta.body).toEqual({
    erro: {
      codigo: "requisicao-invalida",
      mensagem: "Confira o corpo da requisição.",
    },
  });
  expect(resposta.text).not.toContain("conteudoPrivado");
});

test("não inclui detalhes internos em falhas de acesso à sessão", async () => {
  const armazenamento = new MemoryStore();
  const navegador = requisitar.agent(montar({}, armazenamento));
  await navegador.get(BASE + "/csrf").expect(200);
  jest
    .spyOn(armazenamento, "get")
    .mockImplementation((id, concluir) =>
      concluir(new Error("detalhePrivado")),
    );
  const resposta = await navegador.get(BASE + "/sessao").expect(500);
  expect(resposta.body.erro.codigo).toBe("falha-interna");
  expect(resposta.text).not.toContain("detalhePrivado");
});

test("interrompe rotas de sessão quando o armazenamento está desconectado", async () => {
  const armazenamento = new MemoryStore();
  const aplicacao = requisitar(montar({}, armazenamento));
  armazenamento.emit("disconnect");
  const resposta = await aplicacao.get(BASE + "/csrf").expect(503);
  expect(resposta.body.erro.codigo).toBe("sessao-indisponivel");
  expect(resposta.headers["set-cookie"]).toBeUndefined();
  await aplicacao.get("/api/saude").expect(200);
  armazenamento.emit("connect");
  await aplicacao.get(BASE + "/csrf").expect(200);
});

test("responde com erro seguro se a sessão do desafio não puder ser persistida", async () => {
  const armazenamento = new MemoryStore();
  jest
    .spyOn(armazenamento, "set")
    .mockImplementation((id, dados, concluir) =>
      concluir(new Error("detalhePrivado")),
    );
  const resposta = await requisitar(montar({}, armazenamento))
    .get(BASE + "/csrf")
    .expect(500);
  expect(resposta.body.erro.codigo).toBe("falha-interna");
  expect(resposta.body.csrf).toBeUndefined();
  expect(resposta.text).not.toContain("detalhePrivado");
});

test.each(["google", "apple"])(
  "redireciona %s indisponível apenas à origem fixa da loja",
  async (provedor) => {
    const resposta = await requisitar(montar())
      .get(BASE + "/" + provedor + "/inicio?destino=https://outra.example")
      .expect(303);
    expect(resposta.headers.location).toBe(
      ORIGEM + "/#/autenticacao/retorno?erro=autenticacao",
    );
    expect(resposta.headers["cache-control"]).toBe("no-store");
  },
);

test("protege o banco principal de uma configuração de testes equivocada", () => {
  expect(() =>
    configuracaoBanco("teste", { BANCO_USUARIO: "malf", BANCO_NOME: "malf" }),
  ).toThrow("BANCO_TESTE_");
  expect(() =>
    configuracaoBanco("teste", {
      BANCO_TESTE_USUARIO: "malf",
      BANCO_TESTE_NOME: "malf",
    }),
  ).toThrow("_teste");
  expect(() =>
    configuracaoBanco("teste", {
      BANCO_NOME: "malf_teste",
      BANCO_TESTE_USUARIO: "malf",
      BANCO_TESTE_NOME: "malf_teste",
    }),
  ).toThrow("_teste");
  expect(() => lerAmbiente({ SESSAO_SEGREDO: "curto" })).toThrow(
    "SESSAO_SEGREDO",
  );
  expect(() =>
    lerAmbiente({
      SESSAO_SEGREDO: SEGREDO,
      URL_BACKEND: "http://api.malf.example",
    }),
  ).toThrow("HTTPS");
});

test("carrega o bcrypt nativo e verifica apenas a senha correspondente", async () => {
  const senha = randomBytes(24).toString("hex");
  const hash = await bcrypt.hash(senha, 4);
  await expect(bcrypt.compare(senha, hash)).resolves.toBe(true);
  await expect(bcrypt.compare(senha + "x", hash)).resolves.toBe(false);
});
