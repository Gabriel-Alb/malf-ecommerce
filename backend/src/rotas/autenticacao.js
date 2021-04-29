const { Router } = require("express");
const autenticacao = require("../controladores/autenticacao");
const { executar } = require("../intermediarios/erros");

function criarRotasAutenticacao({
  urlFrontend,
  segredo,
  servico,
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
  const indisponivel = autenticacao.socialIndisponivel(urlFrontend);
  rotas.get(
    ["/google/inicio", "/google/retorno", "/apple/inicio"],
    indisponivel,
  );
  if (!servico) return rotas;

  const controle = autenticacao.criarControladorAutenticacao(servico, segredo);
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
