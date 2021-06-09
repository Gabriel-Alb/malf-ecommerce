const { randomBytes } = require("crypto");
const bcrypt = require("bcrypt");
const requisitar = require("supertest");
const { conectarBanco } = require("../../src/configuracoes/banco");
const { lerAmbiente } = require("../../src/configuracoes/ambiente");
const { ArmazenamentoSessoes } = require("../../src/configuracoes/sessao");
const criarAplicacao = require("../../src/aplicacao");
const { TIPOS_EMAIL } = require("../../src/servicos/notificacoes-email");

const executarIntegracao =
  process.env.BANCO_TESTE_EXECUTAR === "true" ? describe : describe.skip;
const API = "/api/v1";
const CARRINHO = "/carrinho";

function prepararLoja({ configuracao = {}, provedores = {} } = {}) {
  const marca = randomBytes(6).toString("hex");
  const senha = randomBytes(14).toString("hex");
  const ambiente = lerAmbiente({
    AMBIENTE: "teste",
    SESSAO_SEGREDO: randomBytes(32).toString("hex"),
    ...configuracao,
  });
  const loja = { marca, senha, ambiente };
  const contas = [];

  beforeAll(async () => {
    loja.banco = conectarBanco("teste");
    await loja.banco.authenticate();
    loja.app = criarAplicacao({
      ...provedores,
      banco: loja.banco,
      ambiente,
      armazenamentoSessao: new ArmazenamentoSessoes(
        loja.banco,
        ambiente.duracaoSessao,
      ),
    });
    loja.modelos = loja.banco.models;
    loja.senhaHash = await bcrypt.hash(senha, 4);
  });

  afterAll(async () => {
    if (!loja.banco) return;
    try {
      if (contas.length) {
        const {
          Pedido,
          SolicitacaoPosVenda,
          ItemSolicitacaoPosVenda,
          HistoricoPosVenda,
          ItemPedido,
          ReservaEstoque,
          IdempotenciaPedido,
          Pagamento,
          EventoPagamento,
          Envio,
          Usuario,
        } = loja.modelos;
        await loja.banco.transaction(async (transacao) => {
          const opcoes = { transaction: transacao };
          const where = { usuarioId: contas };
          const pedidos = await Pedido.findAll({
            ...opcoes,
            attributes: ["id"],
            where,
          });
          const vinculo = { pedidoId: pedidos.map(({ id }) => id) };
          if (vinculo.pedidoId.length) {
            const { PEDIDO, PAGAMENTO, CANCELAMENTO, EXPEDICAO, RASTREAMENTO } = TIPOS_EMAIL;
            await loja.banco.query(`
              DELETE FROM fila_emails
              WHERE tipo = ANY($tipos::text[]) AND split_part(chave, ':', 2) = ANY($ids::text[])
            `, {
              bind: { tipos: [PEDIDO, PAGAMENTO, CANCELAMENTO, EXPEDICAO, RASTREAMENTO], ids: vinculo.pedidoId },
              ...opcoes,
            });
          }
          const solicitacoes = await SolicitacaoPosVenda.findAll({
            ...opcoes, attributes: ["id"], where: vinculo,
          });
          const solicitacaoId = solicitacoes.map(({ id }) => id);
          if (solicitacaoId.length) {
            await loja.banco.query("DELETE FROM fila_emails WHERE tipo LIKE 'pos-venda-%' AND split_part(chave, ':', 2) = ANY($ids::text[])", {
              bind: { ids: solicitacaoId }, ...opcoes,
            });
            await HistoricoPosVenda.destroy({ ...opcoes, where: { solicitacaoId } });
            await ItemSolicitacaoPosVenda.destroy({ ...opcoes, where: { solicitacaoId } });
            await SolicitacaoPosVenda.destroy({ ...opcoes, where: vinculo });
          }
          const itens = await ItemPedido.findAll({
            ...opcoes,
            attributes: ["id"],
            where: vinculo,
          });
          await ReservaEstoque.destroy({
            ...opcoes,
            where: { itemPedidoId: itens.map(({ id }) => id) },
          });
          const pagamentos = await Pagamento.findAll({
            ...opcoes,
            attributes: ["id"],
            where: vinculo,
          });
          await EventoPagamento.destroy({
            ...opcoes,
            where: { pagamentoId: pagamentos.map(({ id }) => id) },
          });
          for (const Modelo of [
            IdempotenciaPedido,
            ItemPedido,
            Pagamento,
            Envio,
          ]) {
            await Modelo.destroy({ ...opcoes, where: vinculo });
          }
          await Pedido.destroy({ ...opcoes, where });
          await Usuario.destroy({ ...opcoes, where: { id: contas } });
        });
      }
    } finally {
      await loja.banco.close();
    }
  });

  loja.navegador = async () => {
    const agente = requisitar.agent(loja.app);
    let csrf;
    async function desafio() {
      csrf = (await agente.get(API + "/autenticacao/csrf").expect(200)).body
        .csrf;
    }
    function enviar(metodo, rota, corpo) {
      const pedido = agente[metodo](API + rota)
        .set("Origin", ambiente.urlFrontend)
        .set("X-CSRF-Token", csrf);
      return corpo === undefined ? pedido : pedido.send(corpo);
    }
    const sessao = {
      agente,
      enviar,
      get: (rota = CARRINHO) => agente.get(API + rota),
      adicionar: (dados) => enviar("post", CARRINHO + "/itens", dados),
      async entrar(usuario) {
        const resposta = await enviar("post", "/autenticacao/entrar", {
          email: usuario.email,
          senha,
        }).expect(200);
        await desafio();
        return resposta;
      },
      async sair() {
        await enviar("post", "/autenticacao/sair").expect(204);
        await desafio();
      },
    };
    await desafio();
    return sessao;
  };

  loja.conta = async (perfil = "cliente") => {
    const conta = await loja.modelos.Usuario.create({
      nome: "Conta de teste",
      email: randomBytes(6).toString("hex") + "@example.test",
      perfil,
      senhaHash: loja.senhaHash,
    });
    contas.push(conta.id);
    return conta;
  };

  loja.produto = async (atributos = {}, dadosGrade = {}) => {
    const sufixo = randomBytes(5).toString("hex");
    const categoria = await loja.modelos.Categoria.create({
      id: "teste-" + sufixo,
      rotulo: "Categoria de teste " + sufixo,
    });
    const produto = await loja.modelos.Produto.create({
      nome: "Peça de teste",
      sku: "TESTE-" + sufixo,
      descricao: "Catálogo de teste",
      categoriaId: categoria.id,
      cor: "Preta",
      precoCentavos: 12000,
      precoOriginalCentavos: 15000,
      ...atributos,
    });
    const variacao = await loja.modelos.VariacaoProduto.create({
      produtoId: produto.id,
      tamanho: "M",
      estoque: 5,
      reservado: 1,
      ...dadosGrade,
    });
    return {
      produto,
      variacao,
      categoria,
      escolha: {
        produtoId: produto.id,
        tamanho: variacao.tamanho,
        ...(variacao.cor ? { variacaoId: variacao.id } : {}),
      },
    };
  };
  return loja;
}

module.exports = { executarIntegracao, prepararLoja, API, CARRINHO };
