const { executarIntegracao, prepararLoja } = require("./apoio/carrinho");
const {
  cotacao,
  somentePac,
  semCobertura,
  rastreamento,
  codigoRastreamento,
} = require("./apoio/provedores-frete");

const medidas = {
  pesoGr: 250,
  comprimentoMm: 270,
  larguraMm: 180,
  alturaMm: 20,
};
const cep = "01001000";
const rota = "/fretes/cotacoes";
const resumo = "/carrinho/resumo";
const endereco = {
  destinatario: "Cliente",
  cep,
  rua: "Rua de teste",
  numero: "10",
  bairro: "Bairro teste",
  cidade: "São Paulo",
  estado: "SP",
};

executarIntegracao(
  "fretes com PostgreSQL isolado e respostas controladas",
  () => {
    const cotar = jest.fn(
      async ({ sCepDestino }) =>
        ({
          99999999: semCobertura,
          99999998: somentePac,
        })[sCepDestino] || cotacao,
    );
    const rastrear = jest.fn(async () => rastreamento);
    const loja = prepararLoja({
      configuracao: {
        CORREIOS_CEP_ORIGEM: "20040002",
        FRETE_EMBALAGEM_PESO_GR: "80",
        FRETE_EMBALAGEM_ESPESSURA_MM: "5",
      },
      provedores: { transporteCorreios: { cotar, rastrear } },
    });

    async function adicionar(agente, atributos = medidas, variacao = {}) {
      const item = await loja.produto(atributos, variacao);
      const { body } = await agente.adicionar(item.escolha).expect(201);
      return { ...item, linha: body.itens[0].linhaId };
    }

    test("calcula PAC e SEDEX, ignora valores do navegador e soma frete após aplicar cupom", async () => {
      const agente = await loja.navegador();
      await adicionar(agente);
      const { codigo } = await loja.modelos.Cupom.create({
        codigo: "FRETE-" + loja.marca.toUpperCase(),
        descontoCentavos: 1001,
      });
      await agente.enviar("put", "/carrinho/cupom", { codigo }).expect(200);
      const { body } = await agente
        .enviar("post", rota, {
          cep,
          pesoGr: 1,
          quantidade: 99,
          precoCentavos: 1,
        })
        .expect(200);
      expect(body.opcoes).toEqual([
        {
          codigo: "pac",
          nome: "PAC",
          preco: 19.95,
          precoCentavos: 1995,
          dias: 5,
        },
        {
          codigo: "sedex",
          nome: "SEDEX",
          preco: 29.9,
          precoCentavos: 2990,
          dias: 2,
        },
      ]);
      expect(cotar.mock.calls[cotar.mock.calls.length - 1][0]).toMatchObject({
        nVlPeso: "0,330",
        nVlComprimento: "28",
        nVlAltura: "3",
      });
      const registro = await loja.modelos.CotacaoFrete.findByPk(body.id);
      expect(registro.pacote).toMatchObject({
        pesoGr: 330,
        composicao: [{ quantidade: 1 }],
      });
      expect(registro.cepOrigem).toBe("20040002");
      expect(registro.cepDestino).toBe(cep);
      const selecao = await agente
        .enviar("post", resumo, {
          cep,
          cotacaoId: body.id,
          codigoFrete: "sedex",
          freteCentavos: 1,
          total: 1,
        })
        .expect(200);
      expect(selecao.body).toMatchObject({
        subtotalCentavos: 12000,
        descontoCentavos: 1001,
        totalCentavos: 13989,
        frete: { precoCentavos: 2990 },
      });
    });

    test("isola a cotação de outros carrinhos, contas e estimativas da página do produto", async () => {
      const a = await loja.navegador();
      const b = await loja.navegador();
      await a.entrar(await loja.conta());
      await b.entrar(await loja.conta());
      const item = await adicionar(a);
      await b.adicionar(item.escolha).expect(201);
      const { body } = await a.enviar("post", rota, { cep }).expect(200);
      const selecao = { cep, cotacaoId: body.id, codigoFrete: "pac" };
      await b.enviar("post", resumo, selecao).expect(404);
      const estimativa = (
        await a
          .enviar("post", rota, { cep, produtoId: item.produto.id })
          .expect(200)
      ).body;
      await a
        .enviar("post", resumo, { ...selecao, cotacaoId: estimativa.id })
        .expect(404);
    });

    test("invalida por quantidade, alterações logísticas, CEP, endereço editado e expiração", async () => {
      const agente = await loja.navegador();
      const conta = await loja.conta();
      await agente.entrar(conta);
      const { linha, produto } = await adicionar(agente);
      const salvo = (
        await agente.enviar("post", "/enderecos", endereco).expect(201)
      ).body;
      const criar = async (dados = { cep }) =>
        (await agente.enviar("post", rota, dados).expect(200)).body.id;
      const selecionar = (cotacaoId, dados = { cep }) =>
        agente.enviar("post", resumo, {
          ...dados,
          cotacaoId,
          codigoFrete: "pac",
        });
      const inicial = await criar();
      await selecionar(inicial, { cep: "20040002" }).expect(409);
      await agente
        .enviar("patch", "/carrinho/itens/" + linha, { quantidade: 2 })
        .expect(200);
      await selecionar(inicial).expect(409);
      const recalculada = await criar();
      expect(
        (await loja.modelos.CotacaoFrete.findByPk(recalculada)).pacote,
      ).toMatchObject({ pesoGr: 580, alturaCm: 5 });
      await produto.update({ pesoGr: 300 });
      await selecionar(recalculada).expect(409);
      const dados = { enderecoId: salvo.id };
      const porEndereco = await criar(dados);
      await selecionar(porEndereco, dados).expect(200);
      await agente
        .enviar("patch", "/enderecos/" + salvo.id, { numero: "20" })
        .expect(200);
      await selecionar(porEndereco, dados).expect(409);
      const expirada = await criar();
      await loja.banco.query(
        "UPDATE cotacoes_frete SET criado_em = now() - interval '1 hour', expira_em = now() - interval '1 minute' WHERE id = $id",
        { bind: { id: expirada } },
      );
      expect((await selecionar(expirada).expect(409)).body.erro.codigo).toBe(
        "cotacao-expirada",
      );
    });

    test("preserva o frete ao aplicar cupom, repetir quantidade ou alterar preço e saldo suficiente", async () => {
      const agente = await loja.navegador();
      const { linha, produto, variacao } = await adicionar(agente);
      const { body: entrega } = await agente
        .enviar("post", rota, { cep })
        .expect(200);
      const { codigo } = await loja.modelos.Cupom.create({
        codigo: "C04-" + loja.marca.toUpperCase(),
        descontoCentavos: 1000,
      });
      await agente.enviar("put", "/carrinho/cupom", { codigo }).expect(200);
      await agente
        .enviar("patch", "/carrinho/itens/" + linha, { quantidade: 1 })
        .expect(200);
      await produto.update({ precoCentavos: 13000, nome: "Nome atualizado" });
      await variacao.update({ estoque: 3 });
      const { body } = await agente
        .enviar("post", resumo, {
          cep,
          cotacaoId: entrega.id,
          codigoFrete: "pac",
        })
        .expect(200);
      expect(body).toMatchObject({
        subtotalCentavos: 13000,
        descontoCentavos: 1000,
        totalCentavos: 13995,
      });
    });

    test("trata produto incompleto, pacote acima do limite e modalidade indisponível", async () => {
      const agente = await loja.navegador();
      const item = await adicionar(agente, {});
      expect(
        (await agente.enviar("post", rota, { cep }).expect(503)).body.erro
          .codigo,
      ).toBe("logistica-incompleta");
      await item.variacao.update({ ...medidas, pesoGr: 30000 });
      expect(
        (await agente.enviar("post", rota, { cep }).expect(422)).body.erro
          .codigo,
      ).toBe("pacote-fora-dos-limites");
      await item.variacao.update(medidas);
      await agente.enviar("post", rota, { cep: "99999999" }).expect(422);
      const parcial = (
        await agente.enviar("post", rota, { cep: "99999998" }).expect(200)
      ).body;
      expect(parcial.opcoes.map(({ codigo }) => codigo)).toEqual(["pac"]);
      await agente
        .enviar("post", resumo, {
          cep: "99999998",
          cotacaoId: parcial.id,
          codigoFrete: "sedex",
        })
        .expect(422);
    });

    test("rejeita resposta fora de ordem quando a composição muda durante a consulta externa", async () => {
      const agente = await loja.navegador();
      const { linha } = await adicionar(agente);
      let liberar;
      let iniciar;
      const iniciou = new Promise((resolver) => {
        iniciar = resolver;
      });
      cotar.mockImplementationOnce(
        () =>
          new Promise((resolver) => {
            liberar = resolver;
            iniciar();
          }),
      );
      const cotando = agente
        .enviar("post", rota, { cep })
        .expect(409)
        .then(({ body }) => body);
      try {
        await iniciou;
        await agente
          .enviar("patch", "/carrinho/itens/" + linha, { quantidade: 2 })
          .expect(200);
      } finally {
        if (liberar) liberar(cotacao);
      }
      expect((await cotando).erro.codigo).toBe("cotacao-expirada");
    });

    test("consulta rastreamento apenas para o titular e preserva endereço de pedido", async () => {
      const conta = await loja.conta();
      const titular = await loja.navegador();
      const visitante = await loja.navegador();
      const outraConta = await loja.navegador();
      await titular.entrar(conta);
      await outraConta.entrar(await loja.conta());
      const salvo = (
        await titular.enviar("post", "/enderecos", endereco).expect(201)
      ).body;
      const pedido = await loja.modelos.Pedido.create({
        usuarioId: conta.id,
        numero: "ENVIO-" + loja.marca,
        cliente: {},
        endereco: salvo,
        frete: {},
        subtotalCentavos: 100,
        descontoCentavos: 0,
        freteCentavos: 1,
        totalCentavos: 101,
        formaPagamento: "pix",
        parcelas: 1,
      });
      const caminho = "/pedidos/" + pedido.id + "/rastreamento";
      const envio = await loja.modelos.Envio.create({
        pedidoId: pedido.id,
        modalidade: "pac",
        codigoRastreamento,
      });
      try {
        await visitante.get(caminho).expect(401);
        await outraConta.get(caminho).expect(404);
        expect(rastrear).not.toHaveBeenCalled();
        await titular.enviar("delete", "/enderecos/" + salvo.id).expect(204);
        await pedido.reload();
        expect(pedido.endereco).toEqual(salvo);
        expect((await titular.get(caminho).expect(200)).body).toMatchObject({
          codigo: codigoRastreamento,
          situacao: "Objeto entregue",
        });
        await envio.update({ codigoRastreamento: null });
        await titular.get(caminho).expect(200, { codigo: "", eventos: [] });
      } finally {
        await envio.destroy();
      }
    });
  },
);
