const criarCorreios = require("../src/servicos/correios-api");
const { lerAmbiente } = require("../src/configuracoes/ambiente");

const codigo = "SQ458226057BR";
const origem = { cepOrigem: "20040002", cepDestino: "01001000" };
const pacote = { pesoGr: 330, comprimentoCm: 28, larguraCm: 19, alturaCm: 3 };
const parametros = {
  SESSAO_SEGREDO: "a".repeat(32),
  CORREIOS_MODO: "api",
  CORREIOS_AMBIENTE: "homologacao",
  CORREIOS_USUARIO: "malf-teste",
  CORREIOS_CODIGO_ACESSO: "segredo-de-fixture",
  CORREIOS_CARTAO_POSTAGEM: "0012345678",
  CORREIOS_CODIGO_PAC: "03298",
  CORREIOS_CODIGO_SEDEX: "03220",
};
const precos = [
  { coProduto: "03220", nuRequisicao: "2", pcFinal: "1.234,56" },
  { coProduto: "03298", nuRequisicao: "1", pcFinal: "19,95" },
];
const prazos = [
  {
    coProduto: "03298",
    nuRequisicao: "1",
    prazoEntrega: 5,
    entregaDomiciliar: "S",
  },
  {
    coProduto: "03220",
    nuRequisicao: "2",
    prazoEntrega: 2,
    entregaDomiciliar: "S",
  },
];

function fornecedor(respostas = {}) {
  const requisitar = jest.fn(
    async (url) =>
      ({
        "/token/v1/autentica/cartaopostagem": {
          token: "token-fixture",
          expiraEm: new Date(Date.now() + 900000).toISOString(),
        },
        "/preco/v1/nacional": precos,
        "/prazo/v1/nacional": prazos,
        ...respostas,
      })[url.pathname],
  );
  return {
    requisitar,
    servico: criarCorreios(lerAmbiente(parametros).frete.correios, requisitar),
  };
}

test("configura a API e restringe o transporte controlado ao ambiente de testes local", () => {
  expect(
    lerAmbiente({ SESSAO_SEGREDO: parametros.SESSAO_SEGREDO }).frete.correios,
  ).toMatchObject({ modo: "indisponivel" });
  expect(lerAmbiente(parametros).frete.correios.origem).toBe(
    "https://apihom.correios.com.br",
  );
  expect(() =>
    lerAmbiente({ ...parametros, CORREIOS_CODIGO_PAC: "03220" }),
  ).toThrow("CORREIOS");
  expect(() =>
    lerAmbiente({
      ...parametros,
      CORREIOS_MODO: "controlado",
      CORREIOS_ORIGEM_TESTE: "http://127.0.0.1:9999",
    }),
  ).toThrow();
  expect(() =>
    lerAmbiente({
      ...parametros,
      AMBIENTE: "teste",
      CORREIOS_MODO: "controlado",
      CORREIOS_ORIGEM_TESTE: "https://example.test",
    }),
  ).toThrow();
});

test("autentica uma vez para cotações concorrentes, transmite o pacote e correlaciona serviços", async () => {
  const { servico, requisitar } = fornecedor();
  const [opcoes] = await Promise.all([
    servico.cotar({ ...origem, pacote }),
    servico.cotar({ ...origem, pacote }),
  ]);
  expect(opcoes).toEqual([
    { codigo: "pac", nome: "PAC", precoCentavos: 1995, dias: 5 },
    { codigo: "sedex", nome: "SEDEX", precoCentavos: 123456, dias: 2 },
  ]);
  const chamadas = (rota) =>
    requisitar.mock.calls.filter(([url]) => url.pathname === rota);
  expect(chamadas("/token/v1/autentica/cartaopostagem")).toHaveLength(1);
  expect(chamadas("/token/v1/autentica/cartaopostagem")[0][1]).toMatchObject({
    autorizacao:
      "Basic " +
      Buffer.from("malf-teste:segredo-de-fixture").toString("base64"),
    corpo: { numero: "0012345678" },
  });
  expect(chamadas("/preco/v1/nacional")[0][1]).toMatchObject({
    autorizacao: "Bearer token-fixture",
    corpo: {
      parametrosProduto: [
        {
          ...origem,
          coProduto: "03298",
          psObjeto: "330",
          tpObjeto: "2",
          comprimento: "28",
          largura: "19",
          altura: "3",
        },
        { coProduto: "03220" },
      ],
    },
  });
  expect(chamadas("/prazo/v1/nacional")[0][1].corpo.parametrosPrazo).toEqual([
    { ...origem, coProduto: "03298", nuRequisicao: "1" },
    { ...origem, coProduto: "03220", nuRequisicao: "2" },
  ]);
});

test("omite entrega fora da cobertura e distingue erro desconhecido de resposta incompleta", async () => {
  const cotar = (linhas) =>
    fornecedor({ "/prazo/v1/nacional": linhas }).servico.cotar({
      ...origem,
      pacote,
    });
  await expect(
    cotar([prazos[0], { ...prazos[1], entregaDomiciliar: "N" }]),
  ).resolves.toHaveLength(1);
  await expect(
    cotar(prazos.map((linha) => ({ ...linha, entregaDomiciliar: "N" }))),
  ).rejects.toMatchObject({ codigo: "frete-indisponivel" });
  await expect(
    cotar([
      prazos[0],
      {
        coProduto: "03220",
        nuRequisicao: "2",
        txErro: "PRZ-008: trecho indisponível",
      },
    ]),
  ).resolves.toHaveLength(1);
  await expect(
    cotar([
      prazos[0],
      { coProduto: "03220", nuRequisicao: "2", txErro: "erro privado" },
    ]),
  ).rejects.toMatchObject({ codigo: "correios-indisponiveis" });
  await expect(cotar([prazos[0]])).rejects.toMatchObject({
    codigo: "correios-resposta-invalida",
  });
  await expect(
    cotar([prazos[0], { ...prazos[1], nuRequisicao: "1" }]),
  ).rejects.toMatchObject({ codigo: "correios-resposta-invalida" });
});

test("correlaciona o objeto consultado e devolve somente os campos públicos do rastreamento", async () => {
  const rota = "/srorastro/v1/objetos/" + codigo;
  const evento = {
    codigo: "BDE",
    tipo: "01",
    descricao: "Objeto entregue",
    dtHrCriado: "2025-04-29T11:00:30",
    unidade: {
      tipo: "Unidade",
      endereco: { cidade: "São Paulo", uf: "SP", logradouro: "Dado privado" },
    },
  };
  const { servico, requisitar } = fornecedor({
    [rota]: { objetos: [{ codObjeto: codigo, eventos: [evento] }] },
  });
  await expect(servico.rastrear(codigo.toLowerCase())).resolves.toEqual({
    codigo,
    situacao: "Objeto entregue",
    eventos: [
      {
        ocorridoEm: evento.dtHrCriado,
        descricao: evento.descricao,
        tipo: "BDE",
        status: "01",
        localizacao: "Unidade · São Paulo · SP",
      },
    ],
  });
  expect(requisitar.mock.calls[1][0].search).toBe("?resultado=T");
  await expect(servico.rastrear("SQ458226059BR")).rejects.toMatchObject({
    codigo: "rastreamento-invalido",
  });
  expect(requisitar).toHaveBeenCalledTimes(2);
  await expect(
    fornecedor({
      [rota]: { objetos: [{ codObjeto: "outro", eventos: [evento] }] },
    }).servico.rastrear(codigo),
  ).rejects.toMatchObject({ codigo: "correios-resposta-invalida" });
});
