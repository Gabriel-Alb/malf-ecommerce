const { createHmac } = require("crypto");
const { QueryTypes } = require("sequelize");
const { normalizarEmail } = require("../validacoes/autenticacao");
const ErroAplicacao = require("../utilitarios/erros");

const JANELA = 15 * 60;
const LIMITES = {
  csrf: [240],
  cadastro: [20, 5],
  entrar: [40, 6],
  recuperacao: [25, 5],
  redefinicao: [25],
  verificacao: [25],
  reenviar: [25, 4],
  senha: [30, 6],
  social: [120],
  "social-vinculo": [30, 6],
  carrinho: [360, 180],
  cupom: [90, 35],
  cep: [60],
  enderecos: [90, 40],
  fretes: [90, 45],
  rastreamento: [30, 15],
  checkout: [120, 60],
  pedidos: [120, 60],
  pagamentos: [90, 35],
  "notificacoes-pagamento": [1200],
};

function limitarRequisicoes(banco, segredo, operacao) {
  const [porIp, porConta] = LIMITES[operacao];
  return async (requisicao, resposta, seguir) => {
    const identificador =
      requisicao.usuario?.id || normalizarEmail(requisicao.body?.email);
    const chaves = [["ip", requisicao.ip, porIp]];
    if (porConta && identificador)
      chaves.push(["conta", identificador, porConta]);
    // A ordem fixa permite manter os dois contadores sem prender uma transação a trabalho externo.
    try {
      for (const [tipo, valor, limite] of chaves) {
        const chave = createHmac("sha256", segredo)
          .update(JSON.stringify([operacao, tipo, valor]))
          .digest("hex");
        const [registro] = await banco.query(
          `
          INSERT INTO limites_autenticacao (chave, tentativas, expira_em)
          VALUES ($chave, 1, statement_timestamp() + $janela * interval '1 second')
          ON CONFLICT (chave) DO UPDATE SET
            tentativas = CASE WHEN limites_autenticacao.expira_em <= statement_timestamp() THEN 1
              ELSE LEAST(limites_autenticacao.tentativas + 1, $limite + 1) END,
            expira_em = CASE WHEN limites_autenticacao.expira_em <= statement_timestamp()
              THEN EXCLUDED.expira_em ELSE limites_autenticacao.expira_em END
          RETURNING tentativas, GREATEST(1, CEIL(EXTRACT(EPOCH FROM expira_em - statement_timestamp()))) AS espera
        `,
          { bind: { chave, janela: JANELA, limite }, type: QueryTypes.SELECT },
        );
        if (registro.tentativas > limite) {
          resposta.set("Retry-After", String(registro.espera));
          throw new ErroAplicacao(
            429,
            "limite-requisicoes",
            "Muitas tentativas. Aguarde antes de tentar novamente.",
          );
        }
      }
      seguir();
    } catch (erro) {
      seguir(erro);
    }
  };
}

module.exports = limitarRequisicoes;
