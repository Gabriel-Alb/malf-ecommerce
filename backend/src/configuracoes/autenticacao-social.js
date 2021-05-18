const { createPrivateKey, createPublicKey } = require("crypto");
const { isIP } = require("net");

function chaveApple(valor) {
  try {
    const chave = createPrivateKey(valor.replace(/\\n/g, "\n"));
    if (chave.asymmetricKeyType !== "ec") return null;
    const algoritmoP256 = Buffer.from("301306072a8648ce3d020106082a8648ce3d030107", "hex");
    const publica = createPublicKey(chave).export({ format: "der", type: "spki" });
    return publica.slice(2, 2 + algoritmoP256.length).equals(algoritmoP256) ? chave : null;
  } catch {
    return null;
  }
}

function configurarSocial(fonte, urlFrontend, urlBackend) {
  const base = urlBackend + "/api/v1/autenticacao/";
  const provedores = {};
  if (fonte.GOOGLE_AUTENTICACAO_ATIVA === "true" && fonte.GOOGLE_CLIENTE_ID && fonte.GOOGLE_CLIENTE_SEGREDO) {
    provedores.google = {
      clienteId: fonte.GOOGLE_CLIENTE_ID,
      segredo: fonte.GOOGLE_CLIENTE_SEGREDO,
      retorno: base + "google/retorno",
    };
  }
  if (fonte.APPLE_AUTENTICACAO_ATIVA === "true" && fonte.APPLE_CLIENTE_ID &&
      fonte.APPLE_EQUIPE_ID && fonte.APPLE_CHAVE_ID && fonte.APPLE_CHAVE_PRIVADA &&
      urlFrontend.startsWith("https:") && urlBackend.startsWith("https:")) {
    const { hostname } = new URL(urlBackend);
    const chave = chaveApple(fonte.APPLE_CHAVE_PRIVADA);
    if (chave && hostname.includes(".") && !isIP(hostname) && !hostname.endsWith(".localhost")) {
      provedores.apple = {
        clienteId: fonte.APPLE_CLIENTE_ID, equipe: fonte.APPLE_EQUIPE_ID,
        chaveId: fonte.APPLE_CHAVE_ID, chave, retorno: base + "apple/retorno",
      };
    }
  }
  return provedores;
}

module.exports = configurarSocial;
