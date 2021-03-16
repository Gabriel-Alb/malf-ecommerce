const { objeto, invalidar } = require("./produtos");
const { validarSelecao, idValido } = require("./fretes");
const { validarEndereco } = require("./enderecos");

function validarRevisao(corpo, nome) {
  const dados = objeto(corpo, "checkout");
  const endereco =
    dados.enderecoId == null
      ? validarEndereco(dados.endereco, false, nome)
      : null;
  return { ...validarSelecao({ ...dados, endereco }), endereco };
}

function validarConfirmacao(corpo, chave) {
  const dados = objeto(corpo, "checkout");
  if (typeof chave !== "string" || !/^[A-Za-z0-9._~:-]{16,128}$/.test(chave)) {
    invalidar("Idempotency-Key", "Informe uma chave de idempotência válida.");
  }
  if (Object.keys(dados).some((campo) => campo !== "resumoId")) {
    invalidar("resumoId", "Envie somente o identificador da revisão.");
  }
  return { resumoId: idValido(dados.resumoId, "resumoId"), chave };
}

module.exports = { validarRevisao, validarConfirmacao };
