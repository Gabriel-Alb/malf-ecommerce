const codigoRastreamento = "SQ458226057BR";

function modalidade(codigo, valor, prazo, erro = "0") {
  return (
    "<cServico><Codigo>" +
    codigo +
    "</Codigo><Valor>" +
    valor +
    "</Valor><PrazoEntrega>" +
    prazo +
    "</PrazoEntrega><EntregaDomiciliar>S</EntregaDomiciliar><Erro>" +
    erro +
    "</Erro></cServico>"
  );
}

const cotacao =
  "<Servicos>" +
  modalidade("04510", "19,95", "5") +
  modalidade("04014", "29,90", "2") +
  "</Servicos>";
const somentePac =
  "<Servicos>" +
  modalidade("04510", "19,95", "5") +
  modalidade("04014", "0,00", "0", "-6") +
  "</Servicos>";
const semCobertura =
  "<Servicos>" +
  modalidade("04510", "0,00", "0", "-6") +
  modalidade("04014", "0,00", "0", "010") +
  "</Servicos>";
const rastreamento =
  "<sroxml><objeto><numero>" +
  codigoRastreamento +
  "</numero>" +
  "<evento><tipo>BDE</tipo><status>01</status><data>05/07/2004</data><hora>11:56</hora>" +
  "<descricao>Objeto entregue</descricao><local>Unidade de distribuição</local><cidade>São Paulo</cidade><uf>SP</uf></evento>" +
  "</objeto></sroxml>";
const rastreamentoInexistente =
  "<sroxml><objeto><numero>" +
  codigoRastreamento +
  "</numero><erro>Objeto não encontrado</erro></objeto></sroxml>";

async function consultarCep(cep) {
  if (cep === "99999998") throw new Error("ViaCEP de teste indisponível");
  if (cep !== "01001000") return '{"erro":true}';
  return JSON.stringify({
    cep: "01001-000",
    logradouro: "Praça da Sé",
    bairro: "Sé",
    localidade: "São Paulo",
    uf: "SP",
  });
}

module.exports = {
  codigoRastreamento,
  cotacao,
  somentePac,
  semCobertura,
  rastreamento,
  rastreamentoInexistente,
  consultarCep,
};
