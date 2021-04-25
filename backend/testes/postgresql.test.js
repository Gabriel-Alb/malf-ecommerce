const { randomBytes } = require("crypto");
const { promisify } = require("util");
const requisitar = require("supertest");
const { conectarBanco } = require("../src/configuracoes/banco");
const { lerAmbiente } = require("../src/configuracoes/ambiente");
const { ArmazenamentoSessoes } = require("../src/configuracoes/sessao");
const definirModelos = require("../src/modelos/indice");
const criarAplicacao = require("../src/aplicacao");

const executarIntegracao =
  process.env.BANCO_TESTE_EXECUTAR === "true" ? describe : describe.skip;

executarIntegracao("PostgreSQL isolado e migrado", () => {
  let banco;
  let modelos;
  let armazenamento;
  const ambiente = lerAmbiente({
    AMBIENTE: "teste",
    SESSAO_SEGREDO: randomBytes(32).toString("hex"),
  });
  const marcador = randomBytes(8).toString("hex");

  beforeAll(async () => {
    banco = conectarBanco("teste");
    await banco.authenticate();
    modelos = definirModelos(banco);
    armazenamento = new ArmazenamentoSessoes(banco, ambiente.duracaoSessao);
  });

  afterAll(async () => {
    if (banco) await banco.close();
  });

  test("persiste sessão e CSRF entre instâncias da aplicação", async () => {
    const primeira = criarAplicacao({
      ambiente,
      armazenamentoSessao: armazenamento,
    });
    const outra = new ArmazenamentoSessoes(banco, ambiente.duracaoSessao);
    const segunda = criarAplicacao({ ambiente, armazenamentoSessao: outra });
    const resposta = await requisitar(primeira)
      .get("/api/v1/autenticacao/csrf")
      .expect(200);
    const cookie = resposta.headers["set-cookie"][0].split(";")[0];
    const persistida = await requisitar(segunda)
      .get("/api/v1/autenticacao/csrf")
      .set("Cookie", cookie)
      .expect(200);
    expect(persistida.body).toEqual(resposta.body);
  });

  test("ignora sessões vencidas e impede regravação após revogação", async () => {
    const lerSessao = promisify(armazenamento.get.bind(armazenamento));
    const gravarSessao = promisify(armazenamento.set.bind(armazenamento));
    const revogarSessao = promisify(armazenamento.destroy.bind(armazenamento));
    const atualizarSessao = promisify(armazenamento.touch.bind(armazenamento));
    const dados = {
      cookie: { expires: new Date(Date.now() + 60000).toISOString() },
    };
    const ativa = "ativa-" + marcador;
    const expirada = "expirada-" + marcador;
    await gravarSessao(ativa, dados);
    expect(await lerSessao(ativa)).toEqual(dados);
    await revogarSessao(ativa);
    await gravarSessao(ativa, dados);
    await atualizarSessao(ativa, dados);
    expect(await lerSessao(ativa)).toBeNull();
    await modelos.Sessao.create({
      id: expirada,
      expiraEm: new Date(Date.now() - 60000),
      dados,
    });
    expect(await lerSessao(expirada)).toBeNull();
    await armazenamento.limparExpiradas();
    expect(await modelos.Sessao.findByPk(expirada)).toBeNull();
  });

  test("todos os modelos mapeiam os nomes e campos das migrações", async () => {
    const [linhas] = await banco.query(`
      SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'
    `);
    expect(Object.keys(modelos)).toHaveLength(25);
    for (const modelo of Object.values(modelos)) {
      const tabela = modelo.getTableName();
      const colunas = linhas
        .filter(({ table_name: nome }) => nome === tabela)
        .map(({ column_name: nome }) => nome)
        .sort();
      expect(colunas).toEqual(
        Object.values(modelo.rawAttributes)
          .map(({ field }) => field)
          .sort(),
      );
    }
  });

  test("integra catálogo, pedido e snapshots com estoque, unicidade e totais validados", async () => {
    const reverter = new Error("Reverter registros exclusivos do teste.");
    const {
      Produto,
      VariacaoProduto,
      Pedido,
      ItemPedido,
      ReservaEstoque,
      IdempotenciaPedido,
    } = modelos;
    await expect(
      banco.transaction(async (transacao) => {
        const opcoes = { transaction: transacao };
        const categoria = await modelos.Categoria.findByPk("camisetas", opcoes);
        expect(categoria.rotulo).toBe("Camisetas");
        const produto = await Produto.create(
          {
            nome: "Peça de teste",
            sku: marcador,
            categoriaId: categoria.id,
            descricao: "",
            precoCentavos: 1250,
          },
          opcoes,
        );
        const atributosEstoque = {
          produtoId: produto.id,
          tamanho: "M",
          estoque: 2,
        };
        const variacao = await VariacaoProduto.create(atributosEstoque, opcoes);
        const pedido = await Pedido.create(
          {
            numero: marcador,
            cliente: { nome: "Conta de teste" },
            endereco: { cep: "01001000" },
            frete: { codigo: "pac" },
            subtotalCentavos: 1250,
            descontoCentavos: 50,
            freteCentavos: 300,
            totalCentavos: 1500,
            formaPagamento: "pix",
            parcelas: 1,
          },
          opcoes,
        );
        const item = await ItemPedido.create(
          {
            pedidoId: pedido.id,
            produtoId: produto.id,
            variacaoId: variacao.id,
            produtoIdentificador: produto.id,
            nome: produto.nome,
            sku: produto.sku,
            precoCentavos: produto.precoCentavos,
            tamanho: "M",
            quantidade: 1,
          },
          opcoes,
        );
        await ReservaEstoque.create(
          {
            itemPedidoId: item.id,
            variacaoId: variacao.id,
            quantidade: 1,
            expiraEm: new Date(Date.now() + 60000),
          },
          opcoes,
        );
        await produto.update(
          { nome: "Novo nome", precoCentavos: 1900 },
          opcoes,
        );
        const historico = await Pedido.findByPk(pedido.id, {
          ...opcoes,
          include: ["itens"],
        });
        expect(historico.itens[0].nome).toBe("Peça de teste");
        expect(historico.itens[0].precoCentavos).toBe(1250);
        expect(historico.itens[0].produtoIdentificador).toBe(produto.id);
        expect(historico.endereco.cep).toBe("01001000");

        const atributosIdempotencia = {
          escopo: "a:" + "f".repeat(64),
          chaveHash: randomBytes(32).toString("hex"),
          requisicaoHash: "1".repeat(64),
          pedidoId: pedido.id,
          resultado: { pedido: pedido.id },
          expiraEm: new Date(Date.now() + 60000),
        };
        await IdempotenciaPedido.create(atributosIdempotencia, opcoes);

        function transacaoFilha(operacao) {
          return banco.transaction(opcoes, (filha) =>
            operacao({ transaction: filha }),
          );
        }
        await expect(
          transacaoFilha((contexto) =>
            VariacaoProduto.create(atributosEstoque, contexto),
          ),
        ).rejects.toMatchObject({ name: "SequelizeUniqueConstraintError" });
        await expect(
          transacaoFilha((contexto) =>
            variacao.update({ reservado: 3 }, contexto),
          ),
        ).rejects.toMatchObject({ parent: { code: "23514" } });
        await expect(
          transacaoFilha((contexto) =>
            pedido.update({ totalCentavos: 1 }, contexto),
          ),
        ).rejects.toMatchObject({ parent: { code: "23514" } });
        await expect(
          transacaoFilha((contexto) =>
            IdempotenciaPedido.create(atributosIdempotencia, contexto),
          ),
        ).rejects.toMatchObject({ name: "SequelizeUniqueConstraintError" });
        throw reverter;
      }),
    ).rejects.toBe(reverter);
    expect(await Produto.findOne({ where: { sku: marcador } })).toBeNull();
  });
});
