const { Router } = require("express");
const autenticacao = require("../controladores/autenticacao");
const { executar } = require("../intermediarios/erros");
const { exigirUsuario } = require("../intermediarios/autenticacao");

function criarRotasAutenticacao({
  segredo,
  servico,
  social,
  consultarUsuario,
  limitar,
}) {
  const rotas = Router();
  if (servico) {
    const limitarNovoDesafio = limitar("csrf");
    rotas.get("/csrf", (requisicao, resposta, seguir) =>
      requisicao.session.csrf
        ? seguir()
        : limitarNovoDesafio(requisicao, resposta, seguir),
    );
  }
  rotas.get("/csrf", autenticacao.obterCsrf);
  rotas.get("/sessao", consultarUsuario, autenticacao.obterSessao);
  const limitarSocial = servico ? limitar("social") : (req, res, seguir) => seguir();
  rotas.get("/provedores", social.provedores);
  rotas.get("/:provedor(google|apple)/inicio", limitarSocial, executar(social.inicio));
  rotas.get("/google/retorno", limitarSocial, executar(social.google));
  rotas.get("/apple/conclusao", limitarSocial, executar(social.apple));
  if (!servico) return rotas;

  const controle = autenticacao.criarControladorAutenticacao(servico, segredo);
  rotas.get("/identidades", consultarUsuario, exigirUsuario, executar(social.vinculos));
  rotas.post("/:provedor(google|apple)/vinculo", consultarUsuario, exigirUsuario,
    limitar("social-vinculo"), executar(social.vinculo));
  rotas.post("/cadastro", limitar("cadastro"), executar(controle.cadastrar));
  rotas.post("/entrar", limitar("entrar"), executar(controle.entrar));
  rotas.post("/sair", controle.sair);
  rotas.post(
    "/recuperacao",
    limitar("recuperacao"),
    executar(controle.recuperar),
  );
  rotas.post(
    "/redefinicao",
    limitar("redefinicao"),
    executar(controle.redefinir),
  );
  rotas.post(
    "/verificacao",
    limitar("verificacao"),
    executar(controle.verificar),
  );
  rotas.post(
    "/verificacao/reenviar",
    limitar("reenviar"),
    executar(controle.reenviarVerificacao),
  );
  return rotas;
}

module.exports = criarRotasAutenticacao;
