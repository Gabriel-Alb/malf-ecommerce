const { randomBytes } = require("crypto");
const { executarIntegracao, prepararLoja } = require("./apoio/carrinho");
const expurgarCarrinhos = require("../src/servicos/expurgo-carrinhos");
const { identificarNavegador } = require("../src/controladores/carrinho");

executarIntegracao("expurgo de carrinhos visitantes", () => {
  const loja = prepararLoja();

  test("remove em lotes e preserva conta, sessão ativa, sincronização, retenção e revisão comercial", async () => {
    const { Carrinho, ItemCarrinho, CotacaoFrete, RevisaoCheckout, Sessao } =
      loja.modelos;
    const conta = await loja.conta();
    const { variacao } = await loja.produto();
    const segredo = loja.ambiente.segredo;
    const hash = (id) => identificarNavegador(segredo, id + loja.marca);
    const carrinhos = [];
    async function criar(atributos, antigo = true) {
      const carrinho = await Carrinho.create(atributos);
      carrinhos.push(carrinho.id);
      if (antigo)
        await loja.banco.query(
          "UPDATE carrinhos SET atualizado_em = now() - interval '40 days' WHERE id = $id",
          { bind: { id: carrinho.id } },
        );
      return carrinho;
    }
    const expirado = await criar({ navegadorHash: hash("expirado") });
    const semSessao = await criar({ navegadorHash: hash("ausente") });
    const ativo = await criar({ navegadorHash: hash("ativo") });
    const sincronizacao = await criar({ navegadorHash: hash("origem") });
    const recente = await criar({ navegadorHash: hash("recente") }, false);
    const comercial = await criar({ navegadorHash: hash("revisao") });
    const autenticado = await criar({ usuarioId: conta.id });
    await Sessao.bulkCreate([
      {
        id: "expirado" + loja.marca,
        dados: {},
        expiraEm: new Date(Date.now() - 60000),
      },
      {
        id: "ativo" + loja.marca,
        dados: {},
        expiraEm: new Date(Date.now() + 60000),
      },
      {
        id: randomBytes(16).toString("hex"),
        dados: { origemCarrinho: hash("origem") },
        expiraEm: new Date(Date.now() + 60000),
      },
    ]);
    const item = await ItemCarrinho.create({
      carrinhoId: expirado.id,
      variacaoId: variacao.id,
      quantidade: 1,
    });
    const cotacoes = await CotacaoFrete.bulkCreate(
      [expirado, comercial].map(({ id }) => ({
        carrinhoId: id,
        versaoCarrinho: 0,
        cepDestino: "01001000",
        cepOrigem: "01001000",
        pacote: {},
        opcoes: [{ codigo: "pac" }],
        expiraEm: new Date(Date.now() + 60000),
      })),
    );
    await RevisaoCheckout.create({
      carrinhoId: comercial.id,
      cotacaoId: cotacoes[1].id,
      versaoCarrinho: 0,
      endereco: {},
      itens: [{}],
      codigoFrete: "pac",
      formaPagamento: "pix",
      parcelas: 1,
      subtotalCentavos: 100,
      descontoCentavos: 0,
      freteCentavos: 10,
      expiraEm: new Date(Date.now() + 60000),
    });
    try {
      expect(
        await expurgarCarrinhos(loja.banco, segredo, 30, 1),
      ).toBeGreaterThanOrEqual(2);
      expect(await Carrinho.findByPk(expirado.id)).toBeNull();
      expect(await Carrinho.findByPk(semSessao.id)).toBeNull();
      expect(await ItemCarrinho.findByPk(item.id)).toBeNull();
      expect(await CotacaoFrete.findByPk(cotacoes[0].id)).toBeNull();
      expect(
        await Carrinho.count({
          where: {
            id: [
              ativo.id,
              recente.id,
              comercial.id,
              autenticado.id,
              sincronizacao.id,
            ],
          },
        }),
      ).toBe(5);
    } finally {
      await Carrinho.destroy({ where: { id: carrinhos } });
    }
  });
});
