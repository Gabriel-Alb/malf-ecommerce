const ErroAplicacao = require("../utilitarios/erros");

const FORMATO_EMAIL =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;
const FORMATO_CODIGO = /^[a-f0-9]{64}$/;

function validarCampos(campos) {
  if (Object.keys(campos).length)
    throw new ErroAplicacao(
      422,
      "validacao",
      "Confira os dados informados.",
      campos,
    );
}

function normalizarEmail(valor) {
  const email = typeof valor === "string" ? valor.trim().toLowerCase() : "";
  if (email.length > 254 || !FORMATO_EMAIL.test(email)) return "";
  const [local, dominio] = email.split("@");
  return local.length <= 64 &&
    dominio.split(".").every((parte) => parte.length <= 63)
    ? email
    : "";
}

function nomeValido(valor) {
  const nome = typeof valor === "string" ? valor.trim() : "";
  const temControle = Array.from(nome).some(
    (caractere) =>
      caractere.charCodeAt(0) < 32 || caractere.charCodeAt(0) === 127,
  );
  return nome.length && nome.length <= 100 && !temControle ? nome : "";
}

function senhaValida(senha, minimo = 8) {
  return (
    typeof senha === "string" &&
    senha.length >= minimo &&
    Buffer.byteLength(senha, "utf8") <= 72 &&
    !senha.includes("\u0000")
  );
}

function validarNovaSenha(dados, campos) {
  if (!senhaValida(dados.senha))
    campos.senha = "Use pelo menos 8 caracteres e até 72 bytes.";
  if (
    Object.prototype.hasOwnProperty.call(dados, "confirmacaoSenha") &&
    dados.senha !== dados.confirmacaoSenha
  ) {
    campos.confirmacaoSenha = "As senhas devem ser iguais.";
  }
}

function validarCadastro(dados) {
  const campos = {};
  const nome = nomeValido(dados.nome);
  const email = normalizarEmail(dados.email);
  if (!nome) campos.nome = "Informe o nome completo, com até 100 caracteres.";
  if (!email) campos.email = "Informe um e-mail válido.";
  validarNovaSenha(dados, campos);
  validarCampos(campos);
  return { nome, email, senha: dados.senha };
}

function validarEmail(dados) {
  const email = normalizarEmail(dados.email);
  validarCampos(email ? {} : { email: "Informe um e-mail válido." });
  return email;
}

function codigoInvalido() {
  return new ErroAplicacao(
    422,
    "codigo-invalido",
    "Código inválido ou expirado.",
    { codigo: "Use um código válido." },
  );
}

function validarCodigo(dados) {
  if (typeof dados.codigo !== "string" || !FORMATO_CODIGO.test(dados.codigo))
    throw codigoInvalido();
  return dados.codigo;
}

module.exports = {
  validarCampos,
  normalizarEmail,
  nomeValido,
  senhaValida,
  validarNovaSenha,
  validarCadastro,
  validarEmail,
  validarCodigo,
  codigoInvalido,
};
