const { createHmac, timingSafeEqual } = require("crypto");
const ErroAplicacao = require("../utilitarios/erros");
const { idNumerico } = require("../servicos/mercado-pago");

const invalida = () =>
  new ErroAplicacao(
    400,
    "notificacao-invalida",
    "Formato de notificação inválido.",
  );

function semDados(corpo) {
  if (
    corpo !== undefined &&
    (!corpo || Array.isArray(corpo) || Object.keys(corpo).length)
  ) {
    throw new ErroAplicacao(
      422,
      "dados-invalidos",
      "Use os valores registrados no pedido.",
    );
  }
}

function avisoLegado(consulta) {
  const id = idNumerico(consulta.id);
  if (!id || !["payment", "merchant_order"].includes(consulta.topic))
    throw invalida();
  return { id, recurso: consulta.topic };
}

function avisoAssinado(requisicao, segredo, agora = Date.now()) {
  const id = idNumerico(requisicao.query["data.id"]);
  const corpo = requisicao.body;
  const evento = idNumerico(corpo?.id);
  if (
    !id ||
    !evento ||
    idNumerico(corpo?.data?.id) !== id ||
    corpo.type !== "payment" ||
    !["payment.created", "payment.updated"].includes(corpo.action) ||
    (requisicao.query.type !== undefined && requisicao.query.type !== "payment")
  )
    throw invalida();

  const assinatura = requisicao.get("x-signature") || "";
  const requisicaoId = requisicao.get("x-request-id") || "";
  const campos = assinatura.split(",").map((parte) => parte.trim());
  const tempo = campos.find((parte) => /^ts=\d{10,13}$/.test(parte))?.slice(3);
  const v1 = campos.find((parte) => /^v1=[a-f0-9]{64}$/i.test(parte))?.slice(3);
  if (
    tempo &&
    v1 &&
    campos.length === 2 &&
    /^[\w-]{1,128}$/.test(requisicaoId) &&
    segredo
  ) {
    const milissegundos =
      tempo.length === 10 ? Number(tempo) * 1000 : Number(tempo);
    const esperado = createHmac("sha256", segredo)
      .update("id:" + id + ";request-id:" + requisicaoId + ";ts:" + tempo + ";")
      .digest();
    if (
      Math.abs(agora - milissegundos) <= 5 * 60 * 1000 &&
      timingSafeEqual(esperado, Buffer.from(v1, "hex"))
    ) {
      return { id, recurso: "payment", assinatura: esperado.toString("hex") };
    }
  }
  throw new ErroAplicacao(
    401,
    "assinatura-invalida",
    "Assinatura da notificação inválida.",
  );
}

module.exports = { semDados, avisoLegado, avisoAssinado };
