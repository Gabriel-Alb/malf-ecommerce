const { createHmac } = require("crypto");
const {
  validarAdicao,
  validarLinha,
  validarQuantidade,
} = require("../validacoes/carrinho");
const { validarCodigo } = require("../validacoes/cupons");

function identificarNavegador(segredo, sessaoId) {
  return createHmac("sha256", segredo)
    .update("carrinho:" + sessaoId)
    .digest("hex");
}

function identificarCarrinho(requisicao, segredo) {
  const autenticado = Boolean(requisicao.usuario);
  const navegadorHash = identificarNavegador(segredo, requisicao.sessionID);
  return {
    titular: autenticado
      ? { usuarioId: requisicao.usuario.id }
      : { navegadorHash },
    navegadorHash,
    sessaoId: requisicao.sessionID,
    origem: autenticado ? requisicao.session.origemCarrinho : null,
  };
}

function criarControladorCarrinho(servico, segredo) {
  const contexto = (requisicao) => identificarCarrinho(requisicao, segredo);

  return {
    async consultar(requisicao, resposta) {
      resposta.json(await servico.consultar(contexto(requisicao)));
    },
    async adicionar(requisicao, resposta) {
      resposta
        .status(201)
        .json(
          await servico.adicionar(
            contexto(requisicao),
            validarAdicao(requisicao.body),
          ),
        );
    },
    async atualizar(requisicao, resposta) {
      resposta.json(
        await servico.atualizar(
          contexto(requisicao),
          validarLinha(requisicao.params.id),
          validarQuantidade(requisicao.body?.quantidade),
        ),
      );
    },
    async remover(requisicao, resposta) {
      resposta.json(
        await servico.remover(
          contexto(requisicao),
          validarLinha(requisicao.params.id),
        ),
      );
    },
    async limpar(requisicao, resposta) {
      resposta.json(await servico.limpar(contexto(requisicao)));
    },
    async aplicarCupom(requisicao, resposta) {
      resposta.json(
        await servico.aplicarCupom(
          contexto(requisicao),
          validarCodigo(requisicao.body?.codigo),
        ),
      );
    },
    async removerCupom(requisicao, resposta) {
      resposta.json(await servico.removerCupom(contexto(requisicao)));
    },
    async sincronizar(requisicao, resposta) {
      resposta.json(await servico.sincronizar(contexto(requisicao)));
    },
  };
}

module.exports = {
  criarControladorCarrinho,
  identificarNavegador,
  identificarCarrinho,
};
