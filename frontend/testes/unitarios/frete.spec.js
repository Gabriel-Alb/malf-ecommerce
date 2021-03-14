import { cotarFrete } from "@/modulos/frete/servicos/frete";

import { assinaturaComposicaoFrete } from "@/modulos/frete/utilitarios/frete";
import { criarServicoEntrega } from "@/modulos/frete/servicos/entrega";

test("a cotação acompanha quantidade e indisponibilidade e sobrevive a alterações de preço e saldo suficiente", () => {
  const item = {
    produto: { id: "1" },
    variacaoId: "2",
    tamanho: "M",
    quantidade: 1,
    disponivel: 5,
    preco: 50,
  };
  const assinatura = assinaturaComposicaoFrete([item]);
  expect(
    assinaturaComposicaoFrete([{ ...item, disponivel: 2, preco: 55 }]),
  ).toBe(assinatura);
  expect(assinaturaComposicaoFrete([{ ...item, quantidade: 2 }])).not.toBe(
    assinatura,
  );
  expect(assinaturaComposicaoFrete([{ ...item, disponivel: 0 }])).not.toBe(
    assinatura,
  );
});

test("valida a seleção do visitante na rota de resumo do carrinho", async () => {
  const solicitar = jest.fn().mockResolvedValue({ frete: { codigo: "pac" } });
  const selecionar = criarServicoEntrega({ solicitar }).selecionar;
  const dados = { cep: "01001000", cotacaoId: "2", codigoFrete: "pac" };
  await expect(selecionar(dados, "sinal")).resolves.toEqual({
    frete: { codigo: "pac" },
  });
  expect(solicitar).toHaveBeenCalledWith("/carrinho/resumo", {
    metodo: "POST",
    dados,
    sinal: "sinal",
  });
});

test("cota PAC e SEDEX para o CEP e a zona de destino", async () => {
  const [proximo, distante] = await Promise.all([
    cotarFrete("01001-000"),
    cotarFrete("80000-100"),
  ]);
  expect(proximo).toEqual([
    { codigo: "pac", nome: "PAC", preco: 15.9, dias: 5 },
    { codigo: "sedex", nome: "SEDEX", preco: 24.9, dias: 1 },
  ]);
  expect(distante).toEqual([
    { codigo: "pac", nome: "PAC", preco: 31.9, dias: 9 },
    { codigo: "sedex", nome: "SEDEX", preco: 48.9, dias: 5 },
  ]);
});

test("retorna erros distintos para CEP inválido e CEP sem cobertura", async () => {
  await expect(cotarFrete("00000-000")).rejects.toThrow("CEP válido");
  await expect(cotarFrete("99999-999")).rejects.toThrow("opções de entrega");
});
