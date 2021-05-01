const { criarExpedicao } = require("../src/servicos/expedicao");
const { classificarEvento, instanteCorreios } = require("../src/servicos/eventos-correios");

test.each([
  ["Objeto entregue ao destinatário", "entregue"],
  ["Objeto entregue ao remetente", "devolvido"],
  ["Objeto será devolvido ao remetente", "devolucao"],
  ["Objeto não entregue - destinatário ausente", "tentativa-entrega"],
  ["Objeto em transferência", "transito"],
  ["Entrega com atraso", "atraso"],
  ["Objeto disponível para retirada", "ocorrencia"],
])("classifica %s", (descricao, tipo) => {
  expect(classificarEvento(descricao)).toBe(tipo);
});

test("interpreta horário dos Correios sem fuso como horário de Brasília", () => {
  expect(instanteCorreios("2021-02-06T14:00:00").toISOString()).toBe("2021-02-06T17:00:00.000Z");
});
test("descarta eventos anteriores à postagem, mesmo quando posteriores à compra", async () => {
  const movimentacoes = { bulkCreate: jest.fn(), findAll: jest.fn().mockResolvedValue([]) };
  const expedicao = criarExpedicao({ models: { MovimentacaoEnvio: movimentacoes } });
  const pedido = { criadoEm: new Date("2026-01-01T12:00:00Z") };
  const envio = {
    id: "1", codigoRastreamento: "codigo", transportadora: "correios", situacao: "postado",
    postadoEm: new Date("2026-01-02T12:00:00.500Z"), update: jest.fn(),
  };
  const rastro = {
    codigo: envio.codigoRastreamento,
    eventos: [
      { tipo: "BDE", status: "01", descricao: "Objeto entregue", ocorridoEm: "2026-01-02T11:59:59Z" },
      { tipo: "PO", status: "01", descricao: "Objeto postado", ocorridoEm: "2026-01-02T12:00:00Z" },
    ],
  };
  await expedicao.aplicarRastreamento({ pedido, envio }, rastro, {});
  expect(movimentacoes.bulkCreate.mock.calls[0][0]).toMatchObject([{ tipo: "postado" }]);
  expect(envio.update).toHaveBeenCalledWith(expect.objectContaining({ situacao: "postado" }), expect.anything());
});
