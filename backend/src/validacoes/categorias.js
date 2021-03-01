const { CATEGORIA, invalidar, objeto, texto, booleano } = require("./produtos");

function validarCategoria(corpo, idAtual) {
  const dados = objeto(corpo, "formulario");
  const id = texto(dados.id === undefined ? idAtual : dados.id, "id", 64);
  if (!CATEGORIA.test(id))
    invalidar("id", "Use letras minúsculas, números e hífens.");
  return {
    id,
    rotulo: texto(dados.rotulo, "rotulo", 100),
    ativo: booleano(dados.ativo, "ativo"),
  };
}

module.exports = validarCategoria;
