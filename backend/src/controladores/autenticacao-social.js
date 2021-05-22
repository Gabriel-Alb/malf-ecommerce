const { emitirDesafio } = require("../intermediarios/csrf");
const { estabelecerSessao, socialIndisponivel } = require("./autenticacao");

const ERROS_PUBLICOS = {
  "social-cancelado": "cancelada",
  "social-vinculo-necessario": "vinculo",
  "social-indisponivel": "indisponivel",
};

function criarControladorSocial(servico, { urlFrontend, urlBackend, segredo }) {
  const retorno = urlFrontend + "/#/autenticacao/retorno";
  const indisponivel = socialIndisponivel(urlFrontend);

  function falha(erro, resposta) {
    if (!erro.estadoHttp) console.error("Falha interna durante o acesso social.");
    return resposta.redirect(303, retorno + "?erro=" + (ERROS_PUBLICOS[erro.codigo] || "autenticacao"));
  }

  async function concluir(provedor, requisicao, resposta) {
    if (!servico) return indisponivel(requisicao, resposta);
    try {
      const { usuario, vinculada } = await servico.concluir(
        provedor, requisicao.sessionID, requisicao.session || {},
        provedor === "apple" ? requisicao.query.retorno : requisicao.query.state,
        requisicao.query,
      );
      await estabelecerSessao(requisicao, usuario, segredo);
      return resposta.redirect(303, retorno + (vinculada ? "?vinculada=1" : ""));
    } catch (erro) {
      return falha(erro, resposta);
    }
  }

  return {
    provedores(requisicao, resposta) {
      return resposta.json({ provedores: servico ? servico.disponiveis() : [] });
    },
    async inicio(requisicao, resposta) {
      if (!servico || !requisicao.session) return indisponivel(requisicao, resposta);
      if (requisicao.session.usuarioId) return resposta.redirect(303, retorno + "?erro=vinculo");
      try {
        const endereco = await servico.iniciar(requisicao.params.provedor, requisicao.sessionID);
        emitirDesafio(requisicao.session);
        await new Promise((resolver, rejeitar) => {
          requisicao.session.save((erro) => erro ? rejeitar(erro) : resolver());
        });
        return resposta.redirect(303, endereco);
      } catch (erro) {
        return falha(erro, resposta);
      }
    },
    google: (requisicao, resposta) => concluir("google", requisicao, resposta),
    apple: (requisicao, resposta) => concluir("apple", requisicao, resposta),
    async prepararApple(requisicao, resposta) {
      if (!servico) return indisponivel(requisicao, resposta);
      try {
        const ticket = await servico.prepararRetornoApple(requisicao.body);
        resposta.set("Referrer-Policy", "no-referrer");
        return resposta.redirect(303, urlBackend + "/api/v1/autenticacao/apple/conclusao?retorno=" + ticket);
      } catch (erro) {
        return falha(erro, resposta);
      }
    },
    async vinculo(requisicao, resposta) {
      const endereco = await servico.iniciarVinculo(
        requisicao.params.provedor, requisicao.sessionID, requisicao.usuario, requisicao.body,
      );
      return resposta.json({ endereco });
    },
    async vinculos(requisicao, resposta) {
      return resposta.json(await servico.vinculos(requisicao.usuario));
    },
  };
}

module.exports = criarControladorSocial;
