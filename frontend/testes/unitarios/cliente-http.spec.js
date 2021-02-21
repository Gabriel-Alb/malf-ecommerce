/** @jest-environment jsdom */
import { criarClienteHttp } from "@/compartilhado/servicos/cliente-http";

const resposta = (status, dados) => ({
  status,
  ok: status < 400,
  json: async () => dados,
});
const base = { baseApi: "/api/v1/", tempoLimite: 500 };

test("compartilha o desafio CSRF em escritas concorrentes e contabiliza as requisições", async () => {
  const requisitar = jest.fn((url) =>
    Promise.resolve(
      resposta(200, url.endsWith("/csrf") ? { csrf: "desafio" } : {}),
    ),
  );
  const aoCarregar = jest.fn();
  const cliente = criarClienteHttp({ ...base, requisitar, aoCarregar });
  await Promise.all([
    cliente.solicitar("/carrinho/itens", {
      metodo: "POST",
      dados: { produtoId: 1 },
    }),
    cliente.solicitar("/carrinho/cupom", {
      metodo: "PUT",
      dados: { codigo: "MALF10" },
    }),
  ]);
  expect(
    requisitar.mock.calls.filter(([url]) => url.endsWith("/csrf")),
  ).toHaveLength(1);
  expect(requisitar).toHaveBeenCalledWith(
    "/api/v1/carrinho/itens",
    expect.objectContaining({
      credentials: "include",
      headers: expect.objectContaining({ "X-CSRF-Token": "desafio" }),
      body: '{"produtoId":1}',
    }),
  );
  expect(aoCarregar).toHaveBeenLastCalledWith(0);
});

test("invalida a sessão em 401 e preserva os erros específicos de validação", async () => {
  const aoExpirar = jest.fn();
  const requisitar = jest
    .fn()
    .mockResolvedValueOnce(resposta(401, {}))
    .mockResolvedValueOnce(
      resposta(401, { erro: { codigo: "sessao-expirada" } }),
    )
    .mockResolvedValueOnce(
      resposta(422, {
        erro: { codigo: "validacao", campos: { cep: "Confira o CEP." } },
      }),
    );
  const cliente = criarClienteHttp({ ...base, requisitar, aoExpirar });
  await expect(
    cliente.solicitar("/autenticacao/sessao", { ignorarExpiracao: true }),
  ).rejects.toMatchObject({ estadoHttp: 401 });
  expect(aoExpirar).not.toHaveBeenCalled();
  await expect(cliente.solicitar("/pedidos")).rejects.toMatchObject({
    codigo: "sessao-expirada",
  });
  expect(aoExpirar).toHaveBeenCalledTimes(1);
  await expect(
    cliente.solicitar("/enderecos/cep/01001000"),
  ).rejects.toMatchObject({ campos: { cep: "Confira o CEP." } });
});

test("distingue cancelamento, prazo e falha de conexão", async () => {
  const requisitar = jest.fn(
    (url, { signal }) =>
      new Promise((resolver, rejeitar) =>
        signal.addEventListener("abort", rejeitar),
      ),
  );
  const cliente = criarClienteHttp({ ...base, tempoLimite: 10, requisitar });
  const sinalCancelado = { aborted: true, removeEventListener: jest.fn() };
  await expect(
    cliente.solicitar("/produtos", { sinal: sinalCancelado }),
  ).rejects.toMatchObject({ codigo: "cancelada" });
  expect(requisitar).not.toHaveBeenCalled();
  await expect(cliente.solicitar("/produtos")).rejects.toMatchObject({
    codigo: "tempo-limite",
  });
  requisitar.mockRejectedValueOnce(new Error("offline"));
  await expect(cliente.solicitar("/produtos")).rejects.toMatchObject({
    codigo: "conexao",
  });
});
