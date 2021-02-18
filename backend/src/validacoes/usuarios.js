const {
  nomeValido,
  senhaValida,
  validarCampos,
  validarNovaSenha,
} = require("./autenticacao");

function validarPerfil(dados) {
  const nome = nomeValido(dados.nome);
  validarCampos(
    nome ? {} : { nome: "Informe o nome completo, com até 100 caracteres." },
  );
  return nome;
}

function validarAlteracaoSenha(dados) {
  const campos = {};
  if (!senhaValida(dados.senhaAtual, 1))
    campos.senhaAtual = "Informe a senha atual.";
  validarNovaSenha(dados, campos);
  validarCampos(campos);
}

module.exports = { validarPerfil, validarAlteracaoSenha };
