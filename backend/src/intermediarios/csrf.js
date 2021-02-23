const { randomBytes, timingSafeEqual } = require("crypto");
const ErroAplicacao = require("../utilitarios/erros");

const FORMATO_TOKEN = /^[a-f0-9]{64}$/;
const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

function emitirDesafio(sessao) {
  if (!sessao.csrf) sessao.csrf = randomBytes(32).toString("hex");
  return sessao.csrf;
}

function obterOrigem(requisicao) {
  const origem = requisicao.get("Origin");
  if (origem) return origem;
  try {
    return new URL(requisicao.get("Referer")).origin;
  } catch {
    return null;
  }
}

function protegerCsrf(origens) {
  return (requisicao, resposta, seguir) => {
    if (METODOS_SEGUROS.has(requisicao.method)) return seguir();
    const informado = requisicao.get("X-CSRF-Token");
    const esperado = requisicao.session?.csrf;
    if (
      !origens.has(obterOrigem(requisicao)) ||
      !FORMATO_TOKEN.test(informado) ||
      !FORMATO_TOKEN.test(esperado) ||
      !timingSafeEqual(
        Buffer.from(informado, "hex"),
        Buffer.from(esperado, "hex"),
      )
    ) {
      return seguir(
        new ErroAplicacao(
          403,
          "csrf-invalido",
          "A sessão precisa ser atualizada. Tente novamente.",
        ),
      );
    }
    return seguir();
  };
}

module.exports = { emitirDesafio, protegerCsrf };
