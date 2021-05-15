const { createServer } = require("http");
const criarCorreios = require("../src/servicos/correios-api");
const { lerAmbiente } = require("../src/configuracoes/ambiente");
const { executarIntegracao } = require("./apoio/carrinho");
const { prepararCheckout } = require("./apoio/checkout");
const { codigoRastreamento } = require("./apoio/provedores-frete");

const TOKEN = "/token/v1/autentica/cartaopostagem";
const PRECO = "/preco/v1/nacional";
const PRAZO = "/prazo/v1/nacional";
const RASTRO = "/srorastro/v1/objetos/" + codigoRastreamento + "?resultado=T";
const configuracao = {
  AMBIENTE: "teste",
  SESSAO_SEGREDO: "a".repeat(32),
  CORREIOS_MODO: "controlado",
  CORREIOS_ORIGEM_TESTE: "http://127.0.0.1:1",
  CORREIOS_USUARIO: "loja-fixture",
  CORREIOS_CODIGO_ACESSO: "acesso-fixture",
  CORREIOS_CARTAO_POSTAGEM: "0012345678",
  CORREIOS_CONTRATO: "0099999999",
  CORREIOS_DR: "72",
  CORREIOS_CODIGO_PAC: "03298",
  CORREIOS_CODIGO_SEDEX: "03220",
};
const consulta = {
  cepOrigem: "01310100",
  cepDestino: "01001000",
  pacote: { pesoGr: 300, comprimentoCm: 22, larguraCm: 18, alturaCm: 4 },
};
const opcoes = [
  { codigo: "pac", nome: "PAC", precoCentavos: 1995, dias: 5 },
  { codigo: "sedex", nome: "SEDEX", precoCentavos: 2990, dias: 2 },
];
const evento = {
  codigo: "BDE",
  tipo: "01",
  dtHrCriado: "2025-04-29T11:00:30",
  descricao: "Objeto entregue",
};

function fornecedor({ url, corpo }, token = "token-fixture") {
  if (url === TOKEN) {
    return {
      token,
      expiraEm: "2099-04-29T12:30:00",
      zoneOffset: "-03:00",
    };
  }
  if (url === PRECO) {
    return corpo.parametrosProduto.map(({ coProduto, nuRequisicao }, i) => ({
      coProduto,
      nuRequisicao,
      pcFinal: ["19,95", "29,90"][i],
    }));
  }
  if (url === PRAZO) {
    return corpo.parametrosPrazo.map(({ coProduto, nuRequisicao }, i) => ({
      coProduto,
      nuRequisicao,
      prazoEntrega: opcoes[i].dias,
      entregaDomiciliar: "S",
    }));
  }
  if (url === RASTRO)
    return { objetos: [{ codObjeto: codigoRastreamento, eventos: [evento] }] };
}

let servidor;
let origem;
let chamadas;
let responder;
beforeAll(async () => {
  servidor = createServer((requisicao, resposta) => {
    let dados = "";
    requisicao.setEncoding("utf8");
    requisicao.on("data", (parte) => (dados += parte));
    requisicao.on("end", () => {
      const chamada = {
        metodo: requisicao.method,
        url: requisicao.url,
        autorizacao: requisicao.headers.authorization,
        corpo: dados ? JSON.parse(dados) : null,
      };
      chamadas.push(chamada);
      responder(chamada, resposta);
    });
  });
  await new Promise((resolver, rejeitar) => {
    servidor.once("error", rejeitar);
    servidor.listen(0, "127.0.0.1", resolver);
  });
  origem = "http://127.0.0.1:" + servidor.address().port;
});

afterAll(async () => {
  if (servidor?.listening)
    await new Promise((resolver) => servidor.close(resolver));
});

function json(resposta, corpo, estado = 200) {
  resposta.writeHead(estado, { "Content-Type": "application/json" });
  resposta.end(JSON.stringify(corpo));
}

beforeEach(() => {
  chamadas = [];
  responder = (chamada, resposta) => json(resposta, fornecedor(chamada));
});

function criarCliente(campos = {}) {
  return criarCorreios(
    lerAmbiente({ ...configuracao, CORREIOS_ORIGEM_TESTE: origem, ...campos })
      .frete.correios,
  );
}

test("renova uma vez o token recusado pelos dois lotes e usa o escopo comercial", async () => {
  let tokens = 0;
  responder = (chamada, resposta) => {
    if (chamada.url === TOKEN)
      return json(resposta, fornecedor(chamada, "token-" + ++tokens), 201);
    if (chamada.autorizacao === "Bearer token-1")
      return json(resposta, { msgs: ["detalhe interno"] }, 401);
    return json(resposta, fornecedor(chamada));
  };
  const cliente = criarCliente();
  await expect(cliente.cotar(consulta)).resolves.toEqual(opcoes);
  expect(chamadas.filter(({ url }) => url === TOKEN)).toHaveLength(2);
  expect(chamadas[0].corpo).toEqual({
    numero: "0012345678",
    contrato: "0099999999",
    dr: 72,
  });
  expect(chamadas.find(({ url }) => url === PRECO).corpo.parametrosProduto[0])
    .toMatchObject({ nuContrato: "0099999999", nuDR: 72 });
  expect(chamadas.find(({ url }) => url === PRAZO).corpo.parametrosPrazo[0])
    .not.toHaveProperty("nuContrato");
});

test.each([
  [401, "correios-autenticacao", 2],
  [403, "correios-autenticacao", 1],
  [429, "correios-limite-requisicoes", 1],
  [502, "correios-indisponiveis", 1],
  [404, "rastreamento-inexistente", 1],
])("trata HTTP %i no rastreamento sem expor a resposta", async (estado, codigo, tentativas) => {
  responder = (chamada, resposta) =>
    chamada.url === TOKEN
      ? json(resposta, fornecedor(chamada), 201)
      : json(resposta, { msgs: ["dados privados do fornecedor"] }, estado);
  const erro = await criarCliente().rastrear(codigoRastreamento).catch((falha) => falha);
  expect(erro).toMatchObject({ codigo });
  expect(erro.message).not.toContain("dados privados");
  expect(chamadas.filter(({ url }) => url === RASTRO)).toHaveLength(tentativas);
});

test("respeita o fuso informado na expiração do token", async () => {
  const validade = new Date(Date.now() - 3600000).toISOString().slice(0, 19);
  responder = (_, resposta) =>
    json(resposta, { token: "token-fixture", expiraEm: validade, zoneOffset: "+00:00" }, 201);
  await expect(criarCliente().cotar(consulta)).rejects.toMatchObject({
    codigo: "correios-autenticacao",
  });
  expect(chamadas.map(({ url }) => url)).toEqual([TOKEN]);
});

test("recusa UTF-8 inválido no resultado de rastreamento", async () => {
  responder = (chamada, resposta) => {
    if (chamada.url === TOKEN) return json(resposta, fornecedor(chamada));
    resposta.writeHead(200, { "Content-Type": "application/json" });
    resposta.end(Buffer.from([0x22, 0xff, 0x22]));
  };
  await expect(criarCliente().rastrear(codigoRastreamento)).rejects.toMatchObject({
    codigo: "correios-resposta-invalida",
  });
});

test("encerra a consulta quando o fornecedor não responde", async () => {
  responder = () => {};
  await expect(
    criarCliente({ CORREIOS_TIMEOUT: "200" }).cotar(consulta),
  ).rejects.toMatchObject({ codigo: "correios-timeout" });
  expect(chamadas.map(({ url }) => url)).toEqual([TOKEN]);
});

executarIntegracao("CWS controlado com PostgreSQL", () => {
  beforeAll(() => {
    loja.ambiente.frete.correios.origem = origem;
  });
  const loja = prepararCheckout({
    configuracao,
    provedores: { transporteCorreios: null },
  });

  test("mantém o preço e o prazo da cotação na revisão e no pedido e consulta seu objeto", async () => {
    const compra = await loja.compra();
    expect(compra.entrega.opcoes).toEqual(
      opcoes.map((opcao) => ({ ...opcao, preco: opcao.precoCentavos / 100 })),
    );
    expect(chamadas.find(({ url }) => url === PRECO).corpo.parametrosProduto[0])
      .toMatchObject({
        cepOrigem: consulta.cepOrigem,
        cepDestino: consulta.cepDestino,
        psObjeto: "300",
        tpObjeto: "2",
        comprimento: "22",
        largura: "18",
        altura: "4",
      });
    expect(chamadas).toHaveLength(3);
    responder = (_, resposta) => json(resposta, {}, 503);
    const { body: resumo } = await compra.navegador
      .enviar("post", "/carrinho/resumo", {
        ...compra.contato,
        cotacaoId: compra.entrega.id,
        codigoFrete: "pac",
      })
      .expect(200);
    const revisao = await compra.revisarCompra();
    const { pedido } = (await compra.confirmar(revisao.id).expect(201)).body;
    expect(resumo.frete).toEqual(compra.entrega.opcoes[0]);
    expect(revisao.frete).toEqual(resumo.frete);
    expect(pedido.totalCentavos).toBe(revisao.totalCentavos);
    const detalhe = await compra.navegador.get("/pedidos/" + pedido.id).expect(200);
    expect(detalhe.body).toMatchObject({
      frete: revisao.frete,
      freteCentavos: 1995,
    });
    expect(chamadas).toHaveLength(3);

    await loja.modelos.Envio.update(
      { codigoRastreamento, situacao: "postado", postadoEm: new Date() },
      { where: { pedidoId: pedido.id } },
    );
    responder = (chamada, resposta) => json(resposta, fornecedor(chamada));
    const rota = "/pedidos/" + pedido.id + "/rastreamento";
    await compra.navegador.get(rota).expect(200, { codigo: codigoRastreamento, eventos: [] });
    responder = (chamada, resposta) => {
      const dados = fornecedor(chamada);
      dados.objetos[0].eventos = [{ ...evento, dtHrCriado: new Date().toISOString() }, evento];
      json(resposta, dados);
    };
    const { body } = await compra.navegador.get(rota).expect(200);
    expect(body).toMatchObject({
      codigo: codigoRastreamento,
      situacao: "Objeto entregue",
    });
    expect(chamadas[3]).toMatchObject({
      metodo: "GET",
      url: RASTRO,
      autorizacao: "Bearer token-fixture",
    });
    expect(body.eventos).toHaveLength(1);
    expect(chamadas).toHaveLength(5);
  });

  test("bloqueia CEP inválido e dimensões fora dos limites antes da consulta externa", async () => {
    const { navegador, produto, cotar } = await loja.compra();
    const requisicoesIniciais = chamadas.length;
    const cep = await navegador
      .enviar("post", "/fretes/cotacoes", { cep: "00000-000" })
      .expect(422);
    expect(cep.body.erro.codigo).toBe("cep-invalido");
    await produto.update({ comprimentoMm: 1000 });
    expect((await cotar().expect(422)).body.erro.codigo).toBe("pacote-fora-dos-limites");
    await produto.update({ comprimentoMm: 980, larguraMm: 980 });
    expect((await cotar().expect(422)).body.erro.codigo).toBe("pacote-fora-dos-limites");
    expect(chamadas).toHaveLength(requisicoesIniciais);
  });
});
