const https = require("https");
const { createHash, createPublicKey, sign, verify } = require("crypto");
const ErroAplicacao = require("../utilitarios/erros");

const GOOGLE = "https://accounts.google.com";
const APPLE = "https://appleid.apple.com";
const HTTPS = {
  google: {
    autorizar: GOOGLE + "/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    chaves: "https://www.googleapis.com/oauth2/v3/certs",
    emissores: [GOOGLE, "accounts.google.com"],
    escopo: "openid email",
  },
  apple: {
    autorizar: APPLE + "/auth/authorize",
    token: APPLE + "/auth/token",
    chaves: APPLE + "/auth/keys",
    emissores: [APPLE],
    escopo: "name email",
  },
};
const parteJwt = /^[A-Za-z0-9_-]+$/;

const base64Url = (dados) =>
  dados.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");

const hash = (valor) => createHash("sha256").update(valor).digest("hex");

function invalido() {
  return new ErroAplicacao(400, "social-invalido", "Não foi possível validar o acesso.");
}

function indisponivel() {
  return new ErroAplicacao(503, "social-indisponivel", "Este provedor está temporariamente indisponível.");
}

function requisitar(url, parametros) {
  return new Promise((resolver, rejeitar) => {
    const corpo = parametros?.toString();
    const requisicao = https.request(url, {
      method: corpo ? "POST" : "GET",
      headers: corpo ? {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(corpo),
      } : undefined,
    }, (resposta) => {
      if (resposta.statusCode !== 200) {
        resposta.resume();
        rejeitar(resposta.statusCode === 400 ? invalido() : indisponivel());
        return;
      }
      const partes = [];
      let tamanho = 0;
      resposta.on("data", (parte) => {
        tamanho += parte.length;
        if (tamanho > 65536) requisicao.destroy(indisponivel());
        else partes.push(parte);
      });
      resposta.on("error", () => rejeitar(indisponivel()));
      resposta.on("end", () => {
        try {
          resolver(JSON.parse(Buffer.concat(partes)));
        } catch {
          rejeitar(indisponivel());
        }
      });
    });
    const prazo = setTimeout(() => requisicao.destroy(indisponivel()), 6000);
    requisicao.on("close", () => clearTimeout(prazo));
    requisicao.on("error", () => rejeitar(indisponivel()));
    requisicao.end(corpo);
  });
}

// A versão histórica do Node permite importar chaves PKCS#1, mas ainda não JWK.
function elementoDer(tipo, dados) {
  const tamanho = dados.length < 128
    ? Buffer.from([dados.length])
    : dados.length <= 255
      ? Buffer.from([129, dados.length])
      : Buffer.from([130, dados.length >> 8, dados.length & 255]);
  return Buffer.concat([Buffer.from([tipo]), tamanho, dados]);
}

function inteiroDer(dados) {
  if (dados[0] & 128) dados = Buffer.concat([Buffer.from([0]), dados]);
  return elementoDer(2, dados);
}

function chavePublica({ n, e }) {
  if (typeof n !== "string" || typeof e !== "string" ||
      !parteJwt.test(n) || !parteJwt.test(e) || n.length > 1400 || e.length > 8)
    throw indisponivel();
  const modulo = Buffer.from(n, "base64");
  const expoente = Buffer.from(e, "base64");
  if (modulo.length < 256 || !modulo[0] || !expoente.length || !expoente[0])
    throw indisponivel();
  return createPublicKey({
    key: elementoDer(48, Buffer.concat([inteiroDer(modulo), inteiroDer(expoente)])),
    format: "der",
    type: "pkcs1",
  });
}

function segredoApple({ clienteId, equipe, chaveId, chave }) {
  const iat = Math.floor(Date.now() / 1000);
  const dados = [
    { alg: "ES256", kid: chaveId },
    { iss: equipe, iat, exp: iat + 300, aud: APPLE, sub: clienteId },
  ].map((parte) => base64Url(Buffer.from(JSON.stringify(parte)))).join(".");
  return dados + "." + base64Url(sign("sha256", Buffer.from(dados), {
    key: chave, dsaEncoding: "ieee-p1363",
  }));
}

function lerJwt(token) {
  const partes = typeof token === "string" && token.length <= 16384 ? token.split(".") : [];
  if (partes.length !== 3 || !partes.every((parte) => parteJwt.test(parte)))
    throw invalido();
  try {
    const [cabecalho, dados] = partes.slice(0, 2).map(
      (parte) => JSON.parse(Buffer.from(parte, "base64")),
    );
    if (!cabecalho || cabecalho.alg !== "RS256" || cabecalho.crit ||
        typeof cabecalho.kid !== "string" || !cabecalho.kid || cabecalho.kid.length > 128 ||
        !dados || Array.isArray(dados) || typeof dados !== "object") throw invalido();
    return {
      kid: cabecalho.kid, dados, mensagem: Buffer.from(partes.slice(0, 2).join(".")),
      assinatura: Buffer.from(partes[2], "base64"),
    };
  } catch {
    throw invalido();
  }
}

function validarClaims(dados, emissores, clienteId, nonceHash) {
  const agora = Math.floor(Date.now() / 1000);
  const publico = Array.isArray(dados.aud) ? dados.aud : [dados.aud];
  if (!emissores.includes(dados.iss) || !publico.includes(clienteId) ||
      (dados.azp !== undefined || publico.length > 1) && dados.azp !== clienteId ||
      !Number.isSafeInteger(dados.exp) || dados.exp <= agora ||
      !Number.isSafeInteger(dados.iat) || dados.iat > agora + 60 || dados.iat >= dados.exp ||
      dados.nbf !== undefined && (!Number.isSafeInteger(dados.nbf) || dados.nbf > agora + 60) ||
      typeof dados.sub !== "string" || !/^[!-~]{1,255}$/.test(dados.sub) ||
      typeof dados.nonce !== "string" || hash(dados.nonce) !== nonceHash)
    throw invalido();
  return {
    emissor: emissores[0],
    sujeito: dados.sub,
    email: dados.email_verified === true || dados.email_verified === "true" ? dados.email : null,
    emailAutoritativo: emissores[0] === APPLE ||
      typeof dados.email === "string" && /@gmail\.com$/i.test(dados.email) ||
      typeof dados.hd === "string" && Boolean(dados.hd),
  };
}

function criarProvedor(provedor, configuracao, transporte) {
  const contrato = HTTPS[provedor];
  const google = provedor === "google";
  let chaves = [];
  let obtidasEm = 0;
  let pendente;

  async function enviar(url, parametros) {
    try {
      return await transporte(url, parametros);
    } catch (erro) {
      if (erro.codigo === "social-invalido") throw erro;
      throw indisponivel();
    }
  }

  async function localizarChave(kid) {
    const procurar = () => chaves.find((chave) => chave?.kid === kid &&
      chave.kty === "RSA" && (!chave.alg || chave.alg === "RS256") &&
      (!chave.use || chave.use === "sig"));
    const idade = Date.now() - obtidasEm;
    if (pendente || idade >= 600000 || (!procurar() && idade >= 15000)) {
      if (!pendente) {
        pendente = enviar(contrato.chaves).then((resposta) => {
          if (!Array.isArray(resposta?.keys) || resposta.keys.length > 30)
            throw indisponivel();
          chaves = resposta.keys;
          obtidasEm = Date.now();
        }).finally(() => { pendente = null; });
      }
      await pendente;
    }
    const chave = procurar();
    if (!chave) throw invalido();
    return chavePublica(chave);
  }

  return {
    autorizar(estado, nonce, verificador) {
      const url = new URL(contrato.autorizar);
      url.search = new URLSearchParams({
        client_id: configuracao.clienteId,
        redirect_uri: configuracao.retorno,
        response_type: "code",
        scope: contrato.escopo,
        state: estado,
        nonce,
        ...(google ? {
          code_challenge_method: "S256",
          code_challenge: base64Url(createHash("sha256").update(verificador).digest()),
        } : { response_mode: "form_post" }),
      });
      return url.href;
    },
    async validar(codigo, { nonceHash }, verificador) {
      const parametros = new URLSearchParams({
        code: codigo,
        grant_type: "authorization_code",
        client_id: configuracao.clienteId,
        client_secret: google ? configuracao.segredo : segredoApple(configuracao),
        redirect_uri: configuracao.retorno,
      });
      if (google) parametros.set("code_verifier", verificador);
      const resposta = await enviar(contrato.token, parametros);
      const { kid, dados, mensagem, assinatura } = lerJwt(resposta?.id_token);
      const chave = await localizarChave(kid);
      if (!verify("sha256", mensagem, chave, assinatura)) throw invalido();
      return validarClaims(dados, contrato.emissores, configuracao.clienteId, nonceHash);
    },
  };
}

function criarProvedoresSociais(configuracao = {}, transporte = requisitar) {
  return Object.fromEntries(Object.entries(HTTPS)
    .filter(([provedor]) => configuracao[provedor])
    .map(([provedor]) => [provedor, criarProvedor(provedor, configuracao[provedor], transporte)]));
}

module.exports = { criarProvedoresSociais, hash, invalido, indisponivel };
