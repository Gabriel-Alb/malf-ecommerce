const ErroAplicacao = require("../utilitarios/erros");

function exigirAdministrador(requisicao, resposta, seguir) {
  if (requisicao.usuario.perfil !== "administrador") {
    return seguir(
      new ErroAplicacao(
        403,
        "permissao-insuficiente",
        "Acesso restrito à administração.",
      ),
    );
  }
  return seguir();
}

module.exports = exigirAdministrador;
