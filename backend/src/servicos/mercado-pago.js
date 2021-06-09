const https = require("https");
const ErroAplicacao = require("../utilitarios/erros");

const PROVEDOR = "mercado_pago";
const API = "https://api.mercadopago.com";
const IDENTIDADE = "https://api.mercadolibre.com/users/me";
const HOSTS_CHECKOUT = new Set([
  "www.mercadopago.com.br",
  "sandbox.mercadopago.com.br",
  "www.mercadopago.com",
  "sandbox.mercadopago.com",
]);

class ErroHttpMercadoPago extends Error {
  constructor(status) {
    super("O Mercado Pago recusou a requisição.");
    this.status = status;
  }
}

const rejeicaoDefinitiva = (erro) =>
  erro instanceof ErroHttpMercadoPago &&
  [400, 401, 403, 422].includes(erro.status);
const indisponivel = () =>
  new ErroAplicacao(
    503,
    "mercado-pago-indisponivel",
    "O pagamento está temporariamente indisponível.",
  );
const idNumerico = (valor) =>
  (typeof valor === "string" || Number.isSafeInteger(valor)) &&
  /^[1-9]\d{0,29}$/.test(valor)
    ? String(valor)
    : null;
const idPreferencia = (valor) =>
  typeof valor === "string" && /^[0-9A-Za-z_-]{1,160}$/.test(valor)
    ? valor
    : null;

function centavos(valor) {
  if (typeof valor !== "number" && typeof valor !== "string") return null;
  const partes = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(valor));
  return partes
    ? Number(partes[1]) * 100 + Number((partes[2] || "").padEnd(2, "0"))
    : null;
}

function enderecoCheckout(valor) {
  if (typeof valor !== "string" || valor.length > 512) return null;
  try {
    const url = new URL(valor);
    if (
      url.protocol === "https:" &&
      HOSTS_CHECKOUT.has(url.hostname) &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      /^\/(?:mlb\/)?checkout\//.test(url.pathname)
    )
      return url.href;
  } catch {
    return null;
  }
  return null;
}

function requisitar(url, { metodo, token, timeout, corpo }) {
  return new Promise((resolve, reject) => {
    const dados = corpo && JSON.stringify(corpo);
    const cabecalhos = {
      Authorization: "Bearer " + token,
      Accept: "application/json",
    };
    if (dados)
      Object.assign(cabecalhos, {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(dados),
      });
    const requisicao = https.request(
      url,
      { method: metodo, headers: cabecalhos, agent: false },
      (resposta) => {
        const partes = [];
        let tamanho = 0;
        resposta.on("data", (parte) => {
          tamanho += parte.length;
          if (tamanho > 512 * 1024) {
            requisicao.destroy();
            reject(indisponivel());
          } else partes.push(parte);
        });
        resposta.on("aborted", () => reject(indisponivel()));
        resposta.on("error", () => reject(indisponivel()));
        resposta.on("end", () => {
          if (resposta.statusCode === 404 && metodo === "GET")
            return resolve(null);
          if (resposta.statusCode < 200 || resposta.statusCode >= 300)
            return reject(new ErroHttpMercadoPago(resposta.statusCode));
          try {
            return resolve(JSON.parse(Buffer.concat(partes).toString("utf8")));
          } catch {
            return reject(indisponivel());
          }
        });
      },
    );
    const limite = setTimeout(() => {
      requisicao.destroy();
      reject(indisponivel());
    }, timeout);
    requisicao.on("error", () => reject(indisponivel()));
    requisicao.on("close", () => clearTimeout(limite));
    requisicao.end(dados);
  });
}

function criarMercadoPago(configuracao, transporte) {
  async function enviar(metodo, url, corpo) {
    try {
      return await (transporte || requisitar)(new URL(url, API), {
        metodo,
        corpo,
        timeout: configuracao.timeout,
        token: configuracao.token,
      });
    } catch (erro) {
      if (metodo === "POST" && rejeicaoDefinitiva(erro)) throw erro;
      throw indisponivel();
    }
  }

  let verificacao;
  let validoAte = 0;
  async function verificarConta() {
    if (!configuracao.comercial || validoAte > Date.now()) return;
    if (!verificacao) {
      verificacao = (async () => {
        const conta = await enviar("GET", IDENTIDADE);
        if (
          idNumerico(conta?.id) !== configuracao.conta ||
          conta.site_id !== "MLB" ||
          !Array.isArray(conta.tags) ||
          conta.tags.includes("test_user") !== (configuracao.ambiente === "homologacao")
        )
          throw indisponivel();
        validoAte = Date.now() + 5 * 60 * 1000;
      })().finally(() => {
        verificacao = null;
      });
    }
    await verificacao;
  }

  async function enviarPagamento(metodo, caminho, corpo) {
    await verificarConta();
    return enviar(metodo, caminho, corpo);
  }

  function buscar(caminho, referencia, limite, deslocamento = 0) {
    const consulta = new URLSearchParams({
      ...(caminho === "/v1/payments/search" ? { sort: "id", criteria: "asc" } : {}),
      external_reference: referencia,
      limit: limite,
      offset: deslocamento,
    });
    return enviarPagamento("GET", caminho + "?" + consulta);
  }

  return {
    verificarConta,
    criarPreferencia: (dados) => enviarPagamento("POST", "/checkout/preferences", dados),
    consultarPreferencia: (id) =>
      enviarPagamento("GET", "/checkout/preferences/" + encodeURIComponent(id)),
    buscarPreferencias: (ref) => buscar("/checkout/preferences/search", ref, 2),
    consultarPagamento: (id) =>
      enviarPagamento("GET", "/v1/payments/" + encodeURIComponent(id)),
    consultarReembolso: (pagamentoId, reembolsoId) =>
      enviarPagamento("GET", "/v1/payments/" + encodeURIComponent(pagamentoId) +
        "/refunds/" + encodeURIComponent(reembolsoId)),
    buscarPagamentos: (ref, limite, deslocamento) =>
      buscar("/v1/payments/search", ref, limite, deslocamento),
    consultarOrdem: (id) =>
      enviarPagamento("GET", "/merchant_orders/" + encodeURIComponent(id)),
  };
}

module.exports = {
  criarMercadoPago,
  centavos,
  enderecoCheckout,
  idNumerico,
  idPreferencia,
  indisponivel,
  rejeicaoDefinitiva,
  ErroHttpMercadoPago,
  PROVEDOR,
};
