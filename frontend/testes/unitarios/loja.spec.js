import { criarEstadoGlobal } from "@/nucleo/estado";
import { cotarFrete } from "@/modulos/frete/servicos/frete";

const ITEM_CARRINHO = { produtoId: 1, tamanho: "P" };
const CHAVE_ARMAZENAMENTO = "malf-commerce-v1";

function armazenamentoEmMemoria(inicial = {}) {
  const valores = new Map(Object.entries(inicial));
  return {
    getItem: (chave) => (valores.has(chave) ? valores.get(chave) : null),
    setItem: (chave, valor) => valores.set(chave, valor),
    removeItem: (chave) => valores.delete(chave),
  };
}

async function entrar(estadoGlobal, perfil) {
  const credenciais = await estadoGlobal.dispatch(
    "autenticacao/obterCredenciaisDemonstracao",
    perfil,
  );
  return estadoGlobal.dispatch("autenticacao/entrar", credenciais);
}

function produto(estadoGlobal, id = ITEM_CARRINHO.produtoId) {
  return estadoGlobal.getters["produtos/porId"](id);
}

function finalizacao(frete) {
  return {
    cliente: {
      nome: "Cliente de teste",
      email: "cliente@example.com",
      telefone: "(11) 90000-0000",
    },
    endereco: {
      cep: "01001-000",
      rua: "Rua de Exemplo",
      numero: "100",
      complemento: "",
      bairro: "Centro",
      cidade: "São Paulo",
      estado: "SP",
    },
    frete,
    formaPagamento: "Cartão de crédito",
    parcelas: 2,
  };
}

let armazenamento;
let estadoGlobal;

beforeEach(async () => {
  armazenamento = armazenamentoEmMemoria();
  estadoGlobal = criarEstadoGlobal({ armazenamento });
  await estadoGlobal.dispatch("inicializar");
});

test("adiciona, agrupa, altera e remove itens do carrinho com os totais corretos", async () => {
  expect(estadoGlobal.getters["carrinho/subtotal"]).toBe(0);
  await estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO);
  await estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO);
  expect(estadoGlobal.getters["carrinho/itens"]).toMatchObject([
    { tamanho: "P", quantidade: 2 },
  ]);
  expect(estadoGlobal.getters["carrinho/quantidadeItens"]).toBe(2);

  await estadoGlobal.dispatch("carrinho/definirQuantidade", {
    ...ITEM_CARRINHO,
    quantidade: 3,
  });
  const cotacao = {
    cep: "01001000",
    opcoes: [{ codigo: "pac", nome: "PAC", preco: 15.9, dias: 5 }],
    codigoSelecionado: "pac",
  };
  estadoGlobal.commit("fretes/definirCotacao", cotacao);
  expect(estadoGlobal.getters["carrinho/subtotal"]).toBe(417);
  expect(estadoGlobal.getters["carrinho/total"]).toBe(432.9);

  await estadoGlobal.dispatch("carrinho/removerItem", ITEM_CARRINHO);
  expect(estadoGlobal.getters["carrinho/itens"]).toEqual([]);
  expect(estadoGlobal.getters["carrinho/subtotal"]).toBe(0);
});

test("rejeita quantidades inválidas e tamanhos indisponíveis sem alterar o item existente", async () => {
  await estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO);
  for (const quantidade of [0, -1, 1.5, produto(estadoGlobal).estoque.P + 1]) {
    await expect(
      estadoGlobal.dispatch("carrinho/definirQuantidade", {
        ...ITEM_CARRINHO,
        quantidade,
      }),
    ).rejects.toThrow("Estoque");
  }
  await expect(
    estadoGlobal.dispatch("carrinho/adicionarItem", {
      produtoId: 999,
      tamanho: "P",
    }),
  ).rejects.toThrow("indisponível");
  expect(estadoGlobal.getters["carrinho/quantidadeItens"]).toBe(1);
});

test("mantém as duas unidades em adições simultâneas e persiste o carrinho", async () => {
  await Promise.all([
    estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO),
    estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO),
  ]);
  const reaberto = criarEstadoGlobal({ armazenamento });
  await reaberto.dispatch("inicializar");
  expect(reaberto.getters["carrinho/itens"]).toMatchObject([
    { produto: { id: 1 }, tamanho: "P", quantidade: 2 },
  ]);
});

test("lê os itens do carrinho legado na primeira inicialização", async () => {
  const armazenamentoLegado = armazenamentoEmMemoria({
    "malf-cart": JSON.stringify([
      { productId: 1, size: "P", quantity: 2 },
      { productId: 999, size: "M", quantity: 1 },
    ]),
  });
  const reaberto = criarEstadoGlobal({ armazenamento: armazenamentoLegado });
  await reaberto.dispatch("inicializar");
  expect(reaberto.getters["carrinho/itens"]).toMatchObject([
    { produto: { id: 1 }, tamanho: "P", quantidade: 2 },
  ]);
});

test("atualiza o catálogo simulado salvo e preserva o carrinho e o histórico de pedidos", async () => {
  await estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO);
  const salvo = JSON.parse(armazenamento.getItem(CHAVE_ARMAZENAMENTO));
  delete salvo.mockCatalogVersion;
  salvo.products[0].image = "/produto-antigo.png";
  salvo.products.push({ ...salvo.products[0], id: 4, sku: "AMOSTRA-ANTIGA" });
  salvo.cart.push({ productId: 4, size: "P", quantity: 1 });
  salvo.orders.push(
    { id: 1002, items: [{ productId: 4 }] },
    { id: 1004, items: [{ productId: 4 }] },
  );
  salvo.notifications.push(
    { targetType: "product", targetId: 4 },
    { targetType: "order", targetId: 1002 },
  );
  armazenamento.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(salvo));

  const reaberto = criarEstadoGlobal({ armazenamento });
  await reaberto.dispatch("inicializar");
  expect(reaberto.state.produtos.itens.map(({ id }) => id)).toEqual([1, 2]);
  expect(produto(reaberto).imagem).toBe(produto(estadoGlobal).imagem);
  expect(reaberto.getters["carrinho/quantidadeItens"]).toBe(1);
  expect(reaberto.state.pedidos.itens.map(({ id }) => id)).toEqual([
    1003,
    1004,
  ]);
  expect(reaberto.state.notificacoes.itens).toEqual(
    estadoGlobal.state.notificacoes.itens,
  );

  await reaberto.dispatch("carrinho/adicionarItem", ITEM_CARRINHO);
  const migrado = JSON.parse(armazenamento.getItem(CHAVE_ARMAZENAMENTO));
  expect(migrado.retiredProducts).toEqual([
    { id: 4, stock: salvo.products[2].stock },
  ]);
  expect(migrado.cart).toEqual([{ productId: 1, size: "P", quantity: 2 }]);
});

test("resolve imagens renomeadas do catálogo sem alterar as imagens enviadas pelo usuário", async () => {
  await estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO);
  const salvo = JSON.parse(armazenamento.getItem(CHAVE_ARMAZENAMENTO));
  const imagemEnviada = "data:image/png;base64,AA==";
  salvo.products[0].image = "/img/tee-white-printed.d8de5164.jpg";
  salvo.products[0].images = [
    "/img/tee-black-printed.86724e86.jpg",
    imagemEnviada,
  ];
  salvo.products[1].image = imagemEnviada;
  armazenamento.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(salvo));

  const reaberto = criarEstadoGlobal({ armazenamento });
  await reaberto.dispatch("inicializar");
  expect(produto(reaberto).imagem).toBe(produto(estadoGlobal).imagem);
  expect(produto(reaberto).imagens).toEqual([
    produto(estadoGlobal, 2).imagem,
    imagemEnviada,
  ]);
  expect(produto(reaberto, 2).imagem).toBe(imagemEnviada);
});

test("rejeita credenciais inválidas, restaura a sessão e permite sair", async () => {
  const credenciais = await estadoGlobal.dispatch(
    "autenticacao/obterCredenciaisDemonstracao",
    "administrador",
  );
  await expect(
    estadoGlobal.dispatch("autenticacao/entrar", {
      ...credenciais,
      senha: "incorreta",
    }),
  ).rejects.toThrow("inválidos");
  expect(estadoGlobal.state.autenticacao.sessao).toBeNull();

  await estadoGlobal.dispatch("autenticacao/entrar", {
    ...credenciais,
    email: " " + credenciais.email.toUpperCase() + " ",
  });
  expect(estadoGlobal.state.autenticacao.sessao).toMatchObject({
    perfil: "administrador",
    email: credenciais.email,
  });
  expect(estadoGlobal.state.autenticacao.sessao).not.toHaveProperty("senha");

  const reaberto = criarEstadoGlobal({ armazenamento });
  await reaberto.dispatch("inicializar");
  expect(reaberto.getters["autenticacao/administrador"]).toBe(true);
  await reaberto.dispatch("autenticacao/sair");
  expect(reaberto.state.autenticacao.sessao).toBeNull();
  expect(armazenamento.getItem("malf-session-v1")).toBeNull();
});

test("exige acesso administrativo e rejeita SKU duplicado e estoque desatualizado", async () => {
  const original = produto(estadoGlobal);
  const rascunho = {
    ...original,
    id: undefined,
    nome: "Peça de teste",
    sku: " malf-teste ",
    estoque: { P: 4 },
  };
  await expect(
    estadoGlobal.dispatch("produtos/salvar", { produto: rascunho }),
  ).rejects.toThrow("Acesso restrito");
  await entrar(estadoGlobal, "administrador");

  const criado = await estadoGlobal.dispatch("produtos/salvar", {
    produto: rascunho,
  });
  expect(criado).toMatchObject({
    nome: "Peça de teste",
    sku: "MALF-TESTE",
    estoque: { P: 4 },
  });
  await expect(
    estadoGlobal.dispatch("produtos/salvar", { produto: rascunho }),
  ).rejects.toThrow("SKU");

  const editado = await estadoGlobal.dispatch("produtos/salvar", {
    produto: { ...criado, nome: "Peça atualizada", estoque: { P: 2 } },
    estoqueOriginal: criado.estoque,
  });
  expect(produto(estadoGlobal, criado.id)).toMatchObject({
    nome: editado.nome,
    estoque: { P: 2 },
  });
  await expect(
    estadoGlobal.dispatch("produtos/salvar", {
      produto: { ...criado, estoque: { P: 6 } },
      estoqueOriginal: criado.estoque,
    }),
  ).rejects.toThrow("estoque mudou");
  expect(produto(estadoGlobal, criado.id).estoque.P).toBe(2);
});

test("registra o pedido, baixa o estoque, esvazia o carrinho e devolve estoque uma vez ao cancelar", async () => {
  const quantidadeAnterior = produto(estadoGlobal).estoque.P;
  const [frete] = await cotarFrete("01001-000");
  await estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO);
  await estadoGlobal.dispatch("carrinho/definirQuantidade", {
    ...ITEM_CARRINHO,
    quantidade: 2,
  });
  const pedido = await estadoGlobal.dispatch(
    "pedidos/registrarPedido",
    finalizacao({ ...frete, preco: 0 }),
  );

  expect(pedido).toMatchObject({
    total: 293.9,
    situacao: "pago",
    situacaoPagamento: "aprovado",
    estoqueBaixado: true,
    frete: { codigo: "pac", preco: 15.9 },
    itens: [{ produtoId: 1, preco: 139, quantidade: 2, tamanho: "P" }],
  });
  expect(estadoGlobal.getters["pedidos/porId"](pedido.id)).toEqual(pedido);
  expect(produto(estadoGlobal).estoque.P).toBe(quantidadeAnterior - 2);
  expect(estadoGlobal.getters["carrinho/itens"]).toEqual([]);
  const salvo = JSON.parse(armazenamento.getItem(CHAVE_ARMAZENAMENTO));
  expect(salvo.orders[0]).toMatchObject({
    id: pedido.id,
    status: "paid",
    paymentStatus: "approved",
    stockDeducted: true,
    shipping: { code: "pac", price: 15.9 },
    items: [{ productId: 1, price: 139, quantity: 2, size: "P" }],
  });
  const reaberto = criarEstadoGlobal({ armazenamento });
  await reaberto.dispatch("inicializar");
  expect(reaberto.getters["pedidos/porId"](pedido.id)).toEqual(pedido);

  await entrar(estadoGlobal, "administrador");
  const cancelamento = {
    id: pedido.id,
    situacao: "cancelado",
    rastreamento: "",
  };
  await estadoGlobal.dispatch("pedidos/atualizar", cancelamento);
  await estadoGlobal.dispatch("pedidos/atualizar", cancelamento);
  expect(estadoGlobal.getters["pedidos/porId"](pedido.id)).toMatchObject({
    situacao: "cancelado",
    estoqueBaixado: false,
  });
  expect(produto(estadoGlobal).estoque.P).toBe(quantidadeAnterior);
});

test("preserva pedidos, carrinho e estoque se a gravação da compra falhar", async () => {
  await estadoGlobal.dispatch("carrinho/adicionarItem", ITEM_CARRINHO);
  const [frete] = await cotarFrete("01001-000");
  const salvo = armazenamento.getItem(CHAVE_ARMAZENAMENTO);
  const quantidadeItens = estadoGlobal.getters["carrinho/quantidadeItens"];
  const estoque = produto(estadoGlobal).estoque.P;
  jest.spyOn(armazenamento, "setItem").mockImplementation(() => {
    throw new Error("QuotaExceededError");
  });

  await expect(
    estadoGlobal.dispatch("pedidos/registrarPedido", finalizacao(frete)),
  ).rejects.toThrow("armazenamento local");
  expect(armazenamento.getItem(CHAVE_ARMAZENAMENTO)).toBe(salvo);
  expect(estadoGlobal.getters["carrinho/quantidadeItens"]).toBe(
    quantidadeItens,
  );
  expect(produto(estadoGlobal).estoque.P).toBe(estoque);
  expect(estadoGlobal.getters["pedidos/porId"](1004)).toBeUndefined();
});

test("separa variações de uma peça no carrinho e baixa apenas a variação comprada", async () => {
  await entrar(estadoGlobal, "administrador");
  const original = produto(estadoGlobal);
  const variacoes = [
    { id: "branco-p", cor: "Branco", tamanho: "P", estoque: 3 },
    { id: "preto-p", cor: "Preto", tamanho: "P", estoque: 2 },
  ];
  await estadoGlobal.dispatch("produtos/salvar", {
    produto: { ...original, estoque: {}, variacoes },
  });
  await estadoGlobal.dispatch("carrinho/adicionarItem", {
    ...ITEM_CARRINHO,
    variacaoId: "branco-p",
  });
  await estadoGlobal.dispatch("carrinho/adicionarItem", {
    ...ITEM_CARRINHO,
    variacaoId: "preto-p",
  });
  await estadoGlobal.dispatch("carrinho/removerItem", {
    ...ITEM_CARRINHO,
    variacaoId: "branco-p",
  });
  expect(estadoGlobal.getters["carrinho/itens"]).toMatchObject([
    { variacaoId: "preto-p", cor: "Preto" },
  ]);
  const [frete] = await cotarFrete("01001-000");
  const pedido = await estadoGlobal.dispatch("pedidos/registrarPedido", {
    ...finalizacao(frete),
    cupom: "MALF10",
  });
  expect(pedido).toMatchObject({
    desconto: 13.9,
    total: 141,
    itens: [{ variacaoId: "preto-p" }],
  });
  expect(produto(estadoGlobal).variacoes.map((item) => item.estoque)).toEqual([
    3,
    1,
  ]);
  await estadoGlobal.dispatch("pedidos/atualizar", {
    id: pedido.id,
    situacao: "cancelado",
    rastreamento: "",
  });
  expect(produto(estadoGlobal).variacoes.map((item) => item.estoque)).toEqual([
    3,
    2,
  ]);
});

test("filtra o catálogo por termo e pagina os resultados sem alterar a vitrine", async () => {
  const primeira = await estadoGlobal.dispatch("produtos/listar", {
    busca: "camiseta",
    pagina: 1,
    porPagina: 1,
    ordem: "crescente",
  });
  const segunda = await estadoGlobal.dispatch("produtos/listar", {
    busca: "camiseta",
    pagina: 2,
    porPagina: 1,
    ordem: "crescente",
  });
  expect(primeira).toMatchObject({ itens: [{ id: 1 }], total: 2 });
  expect(segunda).toMatchObject({ itens: [{ id: 2 }], total: 2 });
  expect(estadoGlobal.getters["produtos/ativos"]).toHaveLength(2);
});
