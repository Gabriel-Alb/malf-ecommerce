const { invalidar, objeto, texto, identificador } = require("./produtos");
const ErroAplicacao = require("../utilitarios/erros");

const ESTADOS = new Set(
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
    " ",
  ),
);
const CAMPOS = {
  destinatario: 100,
  identificacao: 60,
  rua: 200,
  numero: 30,
  complemento: 100,
  bairro: 100,
  cidade: 100,
  estado: 2,
};

function normalizarCep(valor) {
  const cep = typeof valor === "string" && valor.trim();
  return cep && /^\d{5}-?\d{3}$/.test(cep) && !/^0{5}-?0{3}$/.test(cep)
    ? cep.replace("-", "")
    : null;
}

function validarCep(valor) {
  const cep = normalizarCep(valor);
  if (!cep)
    throw new ErroAplicacao(
      422,
      "cep-invalido",
      "Informe um CEP válido com 8 dígitos.",
      { cep: "Informe oito dígitos." },
    );
  return cep;
}

function validarEndereco(corpo, parcial = false, nome) {
  const dados = objeto(corpo, "endereco");
  const endereco = {};
  for (const [campo, limite] of Object.entries(CAMPOS)) {
    if (parcial && dados[campo] === undefined) continue;
    const valor =
      campo === "destinatario" && dados[campo] === undefined
        ? nome
        : dados[campo];
    endereco[campo] = texto(
      valor,
      campo,
      limite,
      ["identificacao", "complemento"].includes(campo),
    );
  }
  if (!parcial || dados.cep !== undefined) endereco.cep = validarCep(dados.cep);
  if (endereco.estado) {
    endereco.estado = endereco.estado.toUpperCase();
    if (!ESTADOS.has(endereco.estado))
      invalidar("estado", "Informe uma UF brasileira.");
  }
  return endereco;
}

function validarEnderecoId(valor) {
  const id = identificador(valor);
  if (!id) invalidar("enderecoId", "Selecione um endereço válido.");
  return id;
}

module.exports = {
  CAMPOS,
  ESTADOS,
  normalizarCep,
  validarCep,
  validarEndereco,
  validarEnderecoId,
};
