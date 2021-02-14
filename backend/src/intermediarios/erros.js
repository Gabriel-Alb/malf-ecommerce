const ErroAplicacao = require("../utilitarios/erros");

function rotaInexistente(requisicao, resposta, seguir) {
  seguir(
    new ErroAplicacao(404, "recurso-inexistente", "Recurso não encontrado."),
  );
}

function tratarErro(erro, requisicao, resposta, seguir) {
  if (resposta.headersSent) return seguir(erro);
  let falha = erro instanceof ErroAplicacao ? erro : null;
  if (
    !falha &&
    ["entity.parse.failed", "request.size.invalid", "request.aborted"].includes(
      erro.type,
    )
  ) {
    falha = new ErroAplicacao(
      400,
      "requisicao-invalida",
      "Confira o corpo da requisição.",
    );
  }
  if (!falha && erro.type === "entity.too.large") {
    falha = new ErroAplicacao(
      413,
      "corpo-excede-limite",
      "O corpo da requisição excede o limite.",
    );
  }
  if (
    !falha &&
    ["encoding.unsupported", "charset.unsupported"].includes(erro.type)
  ) {
    falha = new ErroAplicacao(
      415,
      "formato-invalido",
      "Formato de requisição incompatível.",
    );
  }
  if (!falha && erro.name === "SequelizeUniqueConstraintError") {
    const conflitos = {
      envios_transportadora_codigo_rastreamento_key: [
        "rastreamento",
        "Este código já está vinculado a outro envio.",
      ],
      cupons_codigo_key: ["codigo", "Já existe um cupom com este código."],
      categorias_pkey: [
        "id",
        "Já existe uma categoria com este identificador.",
      ],
      categorias_rotulo_unico: [
        "rotulo",
        "Já existe uma categoria com este nome.",
      ],
      produtos_sku_key: ["sku", "Já existe um produto com este SKU."],
      variacoes_produtos_sku_key: [
        "variacoes",
        "Já existe uma variação com este SKU.",
      ],
      variacoes_com_cor: [
        "variacoes",
        "Já existe uma variação com esta cor e tamanho.",
      ],
      variacoes_sem_cor: [
        "estoque",
        "Já existe uma linha de estoque para este tamanho.",
      ],
    };
    const conflito = conflitos[erro.parent?.constraint];
    if (conflito) {
      const [campo, mensagem] = conflito;
      falha = new ErroAplicacao(
        422,
        "validacao",
        "Confira os dados informados.",
        { [campo]: mensagem },
      );
    }
  }
  if (
    !falha &&
    ["23503", "23001"].includes(erro.parent?.code) &&
    erro.parent?.constraint === "produtos_categoria_id_fkey"
  ) {
    falha = new ErroAplicacao(
      409,
      "categoria-vinculada",
      "A categoria possui produtos vinculados.",
    );
  }
  if (!falha)
    falha = new ErroAplicacao(
      500,
      "falha-interna",
      "Não foi possível concluir a operação.",
    );
  const { codigo, message: mensagem, campos } = falha;
  return resposta
    .status(falha.estadoHttp)
    .set("Cache-Control", "no-store")
    .json({ erro: { codigo, mensagem, ...(campos ? { campos } : {}) } });
}

function executar(operacao) {
  return (requisicao, resposta, seguir) =>
    Promise.resolve()
      .then(() => operacao(requisicao, resposta, seguir))
      .catch(seguir);
}

module.exports = { rotaInexistente, tratarErro, executar };
