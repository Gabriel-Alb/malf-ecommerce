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
