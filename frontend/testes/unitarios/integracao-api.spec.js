/** @jest-environment jsdom */
/* eslint-env browser */
import { criarEstadoGlobal } from "@/nucleo/estado";
import {
  enderecoImagemSeguro,
  enderecoPagamentoSeguro,
} from "@/compartilhado/utilitarios/endereco-seguro";
import {
  validarFinalizacao,
  valoresIniciaisFinalizacao,
} from "@/modulos/finalizacao/utilitarios/formulario-finalizacao";

const sessao = {
  id: 7,
  nome: "Cliente Teste",
  perfil: "cliente",
  email: "cliente@example.com",
};
const produto = {
  id: 900,
  ativo: true,
  nome: "Peça da API",
  preco: 99,
  imagem: "https://imagens.example/peca.jpg",
};
const carrinho = {
  subtotal: 99,
  desconto: 0,
  cupom: null,
  itens: [
    {
      linhaId: "linha-1",
      produto,
      quantidade: 1,
      tamanho: "P",
      preco: 99,
      disponivel: 2,
    },
  ],
};

function criarApi(responder) {
  const requisitar = jest.fn(async (url, opcoes) => {
    const caminho = url.replace("/api/v1", "");
    const [status, dados] = await responder(caminho, opcoes);
    return { status, ok: status < 400, json: async () => dados };
  });
  const ambiente = { simulacao: false, baseApi: "/api/v1", tempoLimite: 500 };
  const armazenamento = { getItem: jest.fn(), setItem: jest.fn() };
  const estado = criarEstadoGlobal({ ambiente, armazenamento, requisitar });
  return { estado, requisitar, armazenamento };
}

test("carrega catálogo e carrinho visitante sem acessar armazenamento local ou dados administrativos", async () => {
  const { estado, requisitar, armazenamento } = criarApi((caminho) => {
    if (caminho === "/autenticacao/sessao") return [401, {}];
    if (caminho.startsWith("/produtos?"))
      return [200, { itens: [produto], pagina: 1, porPagina: 12, total: 1 }];
    if (caminho === "/categorias")
      return [200, [{ id: "camisetas", rotulo: "Camisetas" }]];
    if (caminho === "/carrinho") return [200, carrinho];
    throw new Error(caminho);
  });
  await estado.dispatch("inicializar");
  expect(estado.state.autenticacao.sessao).toBeNull();
  expect(requisitar.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/autenticacao/sessao",
    "/api/v1/carrinho",
  ]);
  await estado.dispatch("produtos/carregarVitrine");
  await estado.dispatch("produtos/carregarCategorias");
  expect(estado.getters["produtos/ativos"]).toMatchObject([produto]);
  expect(estado.getters["carrinho/itens"]).toMatchObject(carrinho.itens);
  expect(estado.getters["carrinho/subtotal"]).toBe(99);
  await estado.dispatch("administracao/carregar");
  expect(
    requisitar.mock.calls.some(([url]) => url.includes("/administracao/")),
  ).toBe(false);
  expect(armazenamento.getItem).not.toHaveBeenCalled();
  expect(armazenamento.setItem).not.toHaveBeenCalled();
});

test("sincroniza o carrinho após entrar e envia o pedido com valor resolvido pela API e chave idempotente", async () => {
  const pedido = {
    id: 1,
    numero: "MALF-1",
    situacaoPagamento: "pendente",
    total: 114.9,
  };
  const { estado, requisitar } = criarApi((caminho) => {
    if (caminho === "/autenticacao/csrf") return [200, { csrf: "teste" }];
    if (caminho === "/autenticacao/entrar") return [200, { sessao }];
    if (caminho === "/carrinho/sincronizacao") return [200, carrinho];
    if (caminho === "/pedidos")
      return [
        201,
        { pedido, carrinho: { ...carrinho, itens: [], subtotal: 0 } },
      ];
    throw new Error(caminho);
  });
  await estado.dispatch("autenticacao/entrar", {
    email: sessao.email,
    senha: "senha-de-teste",
  });
  expect(estado.getters["carrinho/quantidadeItens"]).toBe(1);
  const resultado = await estado.dispatch("pedidos/registrarPedido", {
    chave: "chave-1",
    resumoId: "resumo-1",
    cotacaoId: "cotacao-1",
    codigoFrete: "pac",
    formaPagamento: "pix",
    parcelas: 1,
    frete: { codigo: "pac", preco: 0 },
    total: 0,
    numeroCartao: "dado-fora-do-contrato",
  });
  expect(resultado).toEqual(pedido);
  const [, opcoes] = requisitar.mock.calls.find(([url]) =>
    url.endsWith("/pedidos"),
  );
  expect(opcoes.headers["Idempotency-Key"]).toBe("chave-1");
  expect(JSON.parse(opcoes.body)).toEqual({
    resumoId: "resumo-1",
  });
  expect(estado.getters["carrinho/quantidadeItens"]).toBe(0);
});

test("remove dados administrativos quando uma requisição autenticada recebe 401", async () => {
  const { estado } = criarApi((caminho) => {
    if (caminho === "/autenticacao/sessao")
      return [200, { sessao: { ...sessao, perfil: "administrador" } }];
    if (caminho === "/administracao/painel")
      return [
        200,
        {
          vendasRecentes: [],
          notificacoesRecentes: [],
          indicadores: {},
          notificacoesNaoLidas: 0,
        },
      ];
    if (caminho === "/usuarios/me") return [401, {}];
    throw new Error(caminho);
  });
  await estado.dispatch("autenticacao/restaurar");
  await estado.dispatch("administracao/carregar");
  expect(estado.state.administracao.painel).not.toBeNull();
  await expect(estado.dispatch("usuarios/consultar")).rejects.toMatchObject({
    estadoHttp: 401,
  });
  expect(estado.state.autenticacao.sessao).toBeNull();
  expect(estado.state.administracao.painel).toBeNull();
});

test("omite os identificadores opcionais na cotação do carrinho e envia os da cotação de produto", async () => {
  const { estado, requisitar } = criarApi((caminho) => {
    if (caminho === "/autenticacao/csrf") return [200, { csrf: "teste" }];
    if (caminho === "/fretes/cotacoes")
      return [201, { id: "cotacao", opcoes: [] }];
    throw new Error(caminho);
  });
  await estado.dispatch("fretes/cotar", {
    cep: "01001000",
    produtoId: null,
    variacaoId: null,
  });
  await estado.dispatch("fretes/cotar", {
    cep: "01001000",
    produtoId: 900,
    variacaoId: "azul-m",
  });
  const cotacoes = requisitar.mock.calls.filter(([url]) =>
    url.endsWith("/fretes/cotacoes"),
  );
  expect(cotacoes.map(([, opcoes]) => JSON.parse(opcoes.body))).toEqual([
    { cep: "01001000" },
    { cep: "01001000", produtoId: 900, variacaoId: "azul-m" },
  ]);
});

test("valida dados da finalização e rejeita protocolos ativos e imagens SVG em data URLs", () => {
  const valores = valoresIniciaisFinalizacao("00000000");
  expect(valores).not.toHaveProperty("numeroCartao");
  expect(validarFinalizacao(valores, null)).toMatchObject({
    cep: "Informe um CEP válido.",
    modalidade: "Calcule o frete e selecione a modalidade de entrega.",
  });
  expect(enderecoImagemSeguro("javascript:alert(1)")).toBe("");
  expect(enderecoImagemSeguro("data:image/svg+xml;base64,AA==")).toBe("");
  expect(enderecoImagemSeguro("/img/foto.jpg")).toBe("/img/foto.jpg");
  expect(enderecoPagamentoSeguro("http://pagamento.example")).toBe("");
  expect(enderecoPagamentoSeguro("https://pagamento.example/sessao")).toBe(
    "https://pagamento.example/sessao",
  );
});

test("busca uma coleção administrativa por vez e consulta detalhes diretamente, com filtros e sinal", async () => {
  const painel = {
    indicadores: { produtos: 52 },
    vendasRecentes: [],
    notificacoesRecentes: [],
    notificacoesNaoLidas: 34,
  };
  const { estado, requisitar } = criarApi((caminho) => {
    if (caminho === "/autenticacao/sessao")
      return [200, { sessao: { ...sessao, perfil: "administrador" } }];
    if (caminho === "/administracao/painel") return [200, painel];
    if (caminho.startsWith("/administracao/produtos?"))
      return [
        200,
        {
          itens: [{ ...produto, unidadesVendidas: 8 }],
          pagina: 2,
          porPagina: 20,
          total: 52,
        },
      ];
    if (caminho === "/administracao/pedidos/fora%2Fda%20pagina")
      return [200, { id: "fora/da pagina" }];
    throw new Error(caminho);
  });
  await estado.dispatch("autenticacao/restaurar");
  await estado.dispatch("administracao/carregar");
  expect(requisitar).toHaveBeenCalledTimes(2);
  expect(estado.getters["notificacoes/quantidadeNaoLidas"]).toBe(34);
  const controle = new AbortController();
  await expect(
    estado.dispatch("administracao/listar", {
      colecao: "produtos",
      busca: "camiseta branca",
      situacao: "ativo",
      pagina: 2,
      porPagina: 20,
      sinal: controle.signal,
    }),
  ).resolves.toMatchObject({
    itens: [{ ...produto, unidadesVendidas: 8 }],
    pagina: 2,
    total: 52,
  });
  expect(requisitar.mock.calls[2][0]).toBe(
    "/api/v1/administracao/produtos?busca=camiseta+branca&situacao=ativo&pagina=2&porPagina=20",
  );
  expect(estado.state.administracao.painel).toEqual(painel);
  await expect(
    estado.dispatch("administracao/consultar", {
      colecao: "pedidos",
      id: "fora/da pagina",
      sinal: controle.signal,
    }),
  ).resolves.toEqual({ id: "fora/da pagina" });
  expect(requisitar).toHaveBeenCalledTimes(4);
});

test("não aceita uma coleção inteira como resposta de uma página administrativa", async () => {
  const { estado } = criarApi((caminho) =>
    caminho === "/autenticacao/sessao"
      ? [200, { sessao: { ...sessao, perfil: "administrador" } }]
      : [
          200,
          {
            itens: Array(21).fill(produto),
            pagina: 1,
            porPagina: 20,
            total: 21,
          },
        ],
  );
  await estado.dispatch("autenticacao/restaurar");
  await expect(
    estado.dispatch("administracao/listar", {
      colecao: "produtos",
      pagina: 1,
      porPagina: 20,
    }),
  ).rejects.toMatchObject({ codigo: "resposta-invalida" });
});

test("repete a consulta do carrinho como visitante quando a restauração da sessão falha", async () => {
  const { estado, requisitar } = criarApi((caminho) =>
    caminho === "/autenticacao/sessao" ? [503, {}] : [200, carrinho],
  );
  await estado.dispatch("inicializar");
  expect(requisitar.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/autenticacao/sessao",
    "/api/v1/carrinho",
  ]);
  expect(estado.state.autenticacao.erro).toBe(
    "Serviço temporariamente indisponível.",
  );
  expect(estado.getters["carrinho/quantidadeItens"]).toBe(1);
});
