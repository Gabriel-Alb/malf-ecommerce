const { generateKeyPairSync, sign } = require("crypto");

const chave = generateKeyPairSync("rsa", { modulusLength: 2048 });
const apple = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const codificar = (valor) => Buffer.from(valor).toString("base64")
  .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const jose = (valor) => codificar(JSON.stringify(valor));

function lerElemento(dados) {
  const bytes = dados[1] & 127;
  const inicio = dados[1] < 128 ? 2 : 2 + bytes;
  const tamanho = inicio === 2 ? dados[1] : dados.readUIntBE(2, bytes);
  return [dados.slice(inicio, inicio + tamanho), dados.slice(inicio + tamanho)];
}

const [sequencia] = lerElemento(chave.publicKey.export({ type: "pkcs1", format: "der" }));
const [modulo, resto] = lerElemento(sequencia);
const [expoente] = lerElemento(resto);
const jwk = { kty: "RSA", kid: "chave-teste", alg: "RS256",
  n: codificar(modulo.slice(1)), e: codificar(expoente) };

function fornecedor(opcoes = {}) {
  const agora = Math.floor(Date.now() / 1000);
  const campos = {
    iss: "https://accounts.google.com", aud: "google-teste", exp: agora + 300,
    iat: agora, sub: "identificador", nonce: "nonce-teste", email_verified: true,
    email: "cliente@gmail.com", ...opcoes,
  };
  const mensagem = jose({ alg: "RS256", kid: jwk.kid }) + "." + jose(campos);
  const token = mensagem + "." + codificar(sign("sha256", Buffer.from(mensagem), chave.privateKey));
  return { jwk, token };
}

const chaveApplePem = apple.privateKey.export({ format: "pem", type: "pkcs8" });
module.exports = { apple, codificar, fornecedor, jwk, chaveApplePem };
