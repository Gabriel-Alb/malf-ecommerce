const { calcularPrecos, alocarUnidades, diasDesde, motivosDisponiveis } = require("../src/servicos/regras-pos-venda");

const itens = [
  { id: "1", precoCentavos: 5000, quantidade: 3 },
  { id: "2", precoCentavos: 7001, quantidade: 1 },
];

describe("Regras de pós-venda", () => {
  test("rateia cupom e frete por linha, preservando todos os centavos", () => {
    const precos = calcularPrecos({ subtotalCentavos: 22001, descontoCentavos: 3333, freteCentavos: 753 }, itens);
    const linha1 = precos.get("1");
    const linha2 = precos.get("2");
    const primeira = alocarUnidades(linha1, 1, {});
    const segunda = alocarUnidades(linha1, 2, primeira);
    const terceira = alocarUnidades(linha2, 1, {});
    expect(primeira.subtotalLiquidoCentavos + segunda.subtotalLiquidoCentavos + terceira.subtotalLiquidoCentavos).toBe(18668);
    expect(primeira.freteCentavos + segunda.freteCentavos + terceira.freteCentavos).toBe(753);
    expect(alocarUnidades(linha1, 1, segunda)).toEqual(primeira);
  });

  test("usa dias civis de São Paulo e mantém os prazos legais separados", () => {
    const entrega = new Date("2021-01-10T02:59:59.999Z");
    const ultimoDia = new Date("2021-01-17T02:59:59.999Z");
    expect(diasDesde(entrega, ultimoDia)).toBe(7);
    expect(motivosDisponiveis(entrega, ultimoDia, 0).map(({ id }) => id)).toEqual([
      "arrependimento", "defeito-aparente", "defeito-oculto",
    ]);
    expect(motivosDisponiveis(entrega, new Date("2021-05-01T15:00:00Z"), 0).map(({ id }) => id)).toEqual([
      "defeito-oculto",
    ]);
  });
});
