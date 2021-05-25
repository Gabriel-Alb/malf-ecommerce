const { createHash } = require("crypto");
const { criarProvedoresSociais } = require("../src/servicos/provedores-sociais");
const { apple, codificar, fornecedor, jwk } = require("./apoio/provedores-sociais");

function configurar({ token, jwk: publica } = fornecedor()) {
  const transporte = jest.fn(async (url, parametros) =>
    parametros ? { id_token: token } : { keys: [publica] });
  const provedores = criarProvedoresSociais({
    google: { clienteId: "google-teste", segredo: "segredo-teste",
      retorno: "https://api.malf.example/api/v1/autenticacao/google/retorno" },
    apple: { clienteId: "apple-teste", equipe: "EQUIPE", chaveId: "CHAVE",
      chave: apple.privateKey, retorno: "https://api.malf.example/api/v1/autenticacao/apple/retorno" },
  }, transporte);
  return { provedores, transporte };
}

const contexto = { nonceHash: createHash("sha256").update("nonce-teste").digest("hex") };

test("Google inclui PKCE e troca o código apenas no servidor", async () => {
  const { provedores, transporte } = configurar();
  const url = new URL(provedores.google.autorizar("estado", "nonce-teste", "verificador"));
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.get("scope")).toBe("openid email");
  await expect(provedores.google.validar("codigo", contexto, "verificador")).resolves
    .toMatchObject({ sujeito: "identificador", email: "cliente@gmail.com" });
  expect(transporte.mock.calls[0][1].get("code_verifier")).toBe("verificador");
});

test.each([
  { iss: "https://outro.example" }, { aud: "outro" }, { exp: 1 },
  { nonce: "outro" }, { sub: "" }, { aud: ["google-teste", "outro"] },
])("recusa claims incompatíveis %j", async (opcoes) => {
  const { provedores } = configurar(fornecedor(opcoes));
  await expect(provedores.google.validar("codigo", contexto)).rejects.toMatchObject({ codigo: "social-invalido" });
});

test("recusa assinatura inválida", async () => {
  const original = fornecedor();
  const token = original.token.replace(/\.([^.]+)$/, "." + codificar(Buffer.alloc(256)));
  const { provedores } = configurar({ jwk, token });
  await expect(provedores.google.validar("codigo", contexto)).rejects.toMatchObject({ codigo: "social-invalido" });
});

test("Apple usa form_post e assina segredo ES256 sem divulgar a chave", async () => {
  const { provedores, transporte } = configurar(fornecedor({
    iss: "https://appleid.apple.com", aud: "apple-teste",
    email: "cliente@privaterelay.appleid.com", email_verified: "true",
  }));
  const url = new URL(provedores.apple.autorizar("estado", "nonce-teste"));
  expect(url.searchParams.get("response_mode")).toBe("form_post");
  expect(url.searchParams.get("code_challenge")).toBeNull();
  await expect(provedores.apple.validar("codigo", contexto)).resolves.toMatchObject({
    email: "cliente@privaterelay.appleid.com",
  });
  const partes = transporte.mock.calls[0][1].get("client_secret").split(".");
  expect(JSON.parse(Buffer.from(partes[0], "base64"))).toEqual({ alg: "ES256", kid: "CHAVE" });
  expect(Buffer.from(partes[2], "base64")).toHaveLength(64);
});

