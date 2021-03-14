const criarServicoCorreios = require("../src/servicos/correios");
const {
  cotacao,
  somentePac,
  semCobertura,
  rastreamento,
  rastreamentoInexistente,
  codigoRastreamento,
} = require("./apoio/provedores-frete");

const dados = {
  cepOrigem: "01001000",
  cepDestino: "20040002",
  pacote: { pesoGr: 455, comprimentoCm: 28, larguraCm: 18, alturaCm: 4 },
};

test("serializa CalcPrecoPrazo e lê PAC e SEDEX em centavos inteiros", async () => {
  const cotar = jest.fn(async () => cotacao.replace("19,95", "1.234,56"));
  const correios = criarServicoCorreios({ transporte: { cotar } });
  await expect(correios.cotar(dados)).resolves.toEqual([
    { codigo: "pac", nome: "PAC", precoCentavos: 123456, dias: 5 },
    { codigo: "sedex", nome: "SEDEX", precoCentavos: 2990, dias: 2 },
  ]);
  expect(cotar.mock.calls[0][0]).toMatchObject({
    nCdServico: "04510,04014",
    nVlPeso: "0,455",
    nCdFormato: "1",
    nVlComprimento: "28",
    sCepDestino: "20040002",
  });
});

test("suprime a modalidade com restrição e informa destino sem cobertura", async () => {
  const cotar = jest
    .fn()
    .mockResolvedValueOnce(somentePac)
    .mockResolvedValueOnce(semCobertura);
  const correios = criarServicoCorreios({ transporte: { cotar } });
  await expect(correios.cotar(dados)).resolves.toMatchObject([
    { codigo: "pac" },
  ]);
  await expect(correios.cotar(dados)).rejects.toMatchObject({
    estadoHttp: 422,
    codigo: "frete-indisponivel",
  });
});

test("limita o tempo total de consulta e sinaliza o transporte", async () => {
  const cancelado = jest.fn();
  const cotar = (_, controle) =>
    new Promise(() => {
      controle.aoCancelar = cancelado;
    });
  await expect(
    criarServicoCorreios({ timeout: 5, transporte: { cotar } }).cotar(dados),
  ).rejects.toMatchObject({ codigo: "correios-timeout" });
  expect(cancelado).toHaveBeenCalledTimes(1);
});

test.each([
  "<!DOCTYPE Servicos><Servicos/>",
  "<Servicos><cServico></Servicos>",
  " ".repeat(65537),
  cotacao.replace("19,95", "19.95"),
  cotacao.replace("04510", "toString"),
  cotacao.replace(
    "<PrazoEntrega>5</PrazoEntrega>",
    "<PrazoEntrega>0</PrazoEntrega>",
  ),
])("rejeita resposta fora do contrato (%#)", async (corpo) => {
  await expect(
    criarServicoCorreios({ transporte: { cotar: async () => corpo } }).cotar(
      dados,
    ),
  ).rejects.toMatchObject({ codigo: "correios-resposta-invalida" });
});

test("retorna indisponibilidade na ausência ou erro do transporte", async () => {
  await expect(criarServicoCorreios().cotar(dados)).rejects.toMatchObject({
    estadoHttp: 503,
    codigo: "correios-indisponiveis",
  });
  const cotar = async () => {
    throw new Error("falha de conexão");
  };
  await expect(
    criarServicoCorreios({ transporte: { cotar } }).cotar(dados),
  ).rejects.toMatchObject({ codigo: "correios-indisponiveis" });
});

test("valida código S10, lê eventos SRO e distingue objeto inexistente", async () => {
  const rastrear = jest
    .fn()
    .mockResolvedValueOnce(rastreamento)
    .mockResolvedValueOnce(rastreamentoInexistente);
  const correios = criarServicoCorreios({ transporte: { rastrear } });
  await expect(correios.rastrear("SQ458226059BR")).rejects.toMatchObject({
    codigo: "rastreamento-invalido",
  });
  expect(rastrear).not.toHaveBeenCalled();
  await expect(
    correios.rastrear(codigoRastreamento.toLowerCase()),
  ).resolves.toMatchObject({
    codigo: codigoRastreamento,
    situacao: "Objeto entregue",
    eventos: [
      {
        ocorridoEm: "2004-07-05T11:56:00",
        localizacao: "Unidade de distribuição · São Paulo · SP",
      },
    ],
  });
  expect(rastrear.mock.calls[0][0]).toEqual({
    Tipo: "L",
    Resultado: "T",
    Objetos: codigoRastreamento,
  });
  await expect(correios.rastrear(codigoRastreamento)).rejects.toMatchObject({
    codigo: "rastreamento-inexistente",
  });
});
