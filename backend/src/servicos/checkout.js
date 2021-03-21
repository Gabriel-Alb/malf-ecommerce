const { createHash } = require("crypto");
const { isDeepStrictEqual } = require("util");
const { CAMPOS } = require("../validacoes/enderecos");
const { LIMITE_INTEIRO, invalidar } = require("../validacoes/produtos");
const { sessaoObrigatoria } = require("../intermediarios/autenticacao");
const ErroAplicacao = require("../utilitarios/erros");

const VALIDADE_REVISAO_MS = 15 * 60 * 1000;
const RETENCAO_CHAVE_MS = 30 * 24 * 60 * 60 * 1000;
const hash = (valor) => createHash("sha256").update(valor).digest("hex");
const conflito = (codigo, mensagem) => new ErroAplicacao(409, codigo, mensagem);
const composicao = ({ linhaId, variacaoId, produtoId, quantidade }) => ({
  linhaId,
  variacaoId,
  produtoId,
  quantidade,
});
const revisaoExpirada = () =>
  conflito(
    "revisao-expirada",
    "A revisão venceu ou já foi usada. Revise a compra novamente.",
  );

function criarServicoCheckout(banco, carrinhos, cupons, fretes, pedidos) {
  const {
    Usuario,
    Carrinho,
    Endereco,
    RevisaoCheckout,
    IdempotenciaPedido,
    Cupom,
  } = banco.models;

  async function bloquearConta(contexto, usuario, transaction) {
    const atual = await Usuario.findByPk(usuario.id, {
      transaction,
      lock: transaction.LOCK.NO_KEY_UPDATE,
    });
    if (!atual?.ativo || atual.versaoSessao !== usuario.versaoSessao)
      throw sessaoObrigatoria();
    await carrinhos.validarSessao(contexto, transaction);
    return atual;
  }

  async function selecionarEndereco(dados, usuarioId, transaction, revisao) {
    if (!dados.enderecoId) return dados.endereco;
    const registro = await Endereco.findOne({
      where: { id: dados.enderecoId, usuarioId },
      transaction,
      lock: transaction.LOCK.SHARE,
    });
    if (!registro && !revisao)
      throw new ErroAplicacao(
        404,
        "recurso-inexistente",
        "Endereço não encontrado.",
      );
    if (!registro || (revisao && registro.versao !== revisao.endereco.versao)) {
      throw conflito(
        "cotacao-expirada",
        "O endereço mudou. Selecione o endereço e calcule o frete novamente.",
      );
    }
    return Object.fromEntries(
      ["id", "versao", "cep", ...Object.keys(CAMPOS)].map((campo) => [
        campo,
        registro[campo],
      ]),
    );
  }

  async function preparar(contexto, dados, transaction, revisao) {
    const { usuarioId } = contexto.titular;
    const endereco = await selecionarEndereco(
      dados,
      usuarioId,
      transaction,
      revisao,
    );
    const compra = await carrinhos.consultarParaCompra(
      contexto,
      transaction,
      revisao,
    );
    const { carrinho, linhas } = compra;
    const itens = linhas.map(
      ({
        linhaId,
        variacaoId,
        produto,
        precoCentavos,
        quantidade,
        disponivel,
      }) => ({
        linhaId,
        variacaoId,
        produtoId: produto.id,
        precoCentavos,
        quantidade,
        disponivel,
      }),
    );

    if (revisao) {
      if (
        !isDeepStrictEqual(itens.map(composicao), revisao.itens.map(composicao))
      ) {
        throw conflito(
          "carrinho-alterado",
          "O carrinho mudou. Confira os itens e revise a compra novamente.",
        );
      }
      if (
        itens.some(
          (item, i) => item.precoCentavos !== revisao.itens[i].precoCentavos,
        )
      ) {
        throw conflito(
          "preco-alterado",
          "O preço mudou. Confira os valores e revise a compra novamente.",
        );
      }
      if (!isDeepStrictEqual(endereco, revisao.endereco))
        throw revisaoExpirada();
    }

    const subtotalCentavos = linhas.reduce(
      (total, linha) => total + linha.subtotalCentavos,
      0,
    );
    if (subtotalCentavos > LIMITE_INTEIRO)
      invalidar("carrinho", "O subtotal ultrapassa o limite aceito.");
    const registroCupom =
      carrinho.cupomId &&
      (await Cupom.findByPk(carrinho.cupomId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      }));
    let cupom = null;
    let descontoCentavos = 0;
    if (carrinho.cupomId) {
      const avaliacao = await cupons.avaliar(
        registroCupom,
        subtotalCentavos,
        usuarioId,
        { transaction },
      );
      if (avaliacao.motivo) throw conflito("cupom-invalido", avaliacao.motivo);
      descontoCentavos = avaliacao.descontoCentavos;
      cupom = Object.fromEntries(
        [
          "id",
          "codigo",
          "percentualPontosBase",
          "descontoCentavos",
          "minimoCentavos",
          "maximoUsos",
          "maximoUsosPorCliente",
        ].map((campo) => [campo, registroCupom[campo]]),
      );
      cupom.iniciaEm = registroCupom.iniciaEm?.toISOString() ?? null;
      cupom.expiraEm = registroCupom.expiraEm?.toISOString() ?? null;
    }
    if (
      revisao &&
      (!isDeepStrictEqual(cupom, revisao.cupom) ||
        descontoCentavos !== revisao.descontoCentavos)
    ) {
      throw conflito(
        "cupom-alterado",
        "As condições do cupom mudaram. Revise a compra novamente.",
      );
    }

    const { cotacao, opcao } = await fretes.revalidar(
      contexto,
      { ...dados, cep: endereco.cep },
      transaction,
      compra,
    );
    const frete = { ...opcao, preco: opcao.precoCentavos / 100 };
    const freteCentavos = opcao.precoCentavos;
    const totalCentavos = subtotalCentavos - descontoCentavos + freteCentavos;
    if (totalCentavos > LIMITE_INTEIRO)
      invalidar("carrinho", "O total ultrapassa o limite aceito.");
    if (
      revisao &&
      (!isDeepStrictEqual(frete, revisao.frete) ||
        totalCentavos !== revisao.totalCentavos)
    ) {
      throw conflito(
        "cotacao-expirada",
        "As condições de entrega mudaram. Calcule o frete novamente.",
      );
    }
    const expiraEm = new Date(
      Math.min(
        Date.now() + VALIDADE_REVISAO_MS,
        cotacao.expiraEm.getTime(),
        registroCupom?.expiraEm?.getTime() ?? Infinity,
      ),
    );
    return {
      compra,
      snapshot: {
        carrinhoId: carrinho.id,
        versaoCarrinho: carrinho.versao,
        cotacaoId: cotacao.id,
        codigoFrete: opcao.codigo,
        itens,
        endereco,
        cupom,
        frete,
        subtotalCentavos,
        descontoCentavos,
        freteCentavos,
        totalCentavos,
        expiraEm,
        parcelas: 1,
      },
    };
  }

  async function revisar(contexto, usuario, dados) {
    return banco.transaction(async (transaction) => {
      await bloquearConta(contexto, usuario, transaction);
      const { compra, snapshot } = await preparar(contexto, dados, transaction);
      const agora = new Date();
      if (snapshot.expiraEm <= agora) throw revisaoExpirada();
      const revisao = await RevisaoCheckout.create(
        { ...snapshot, criadoEm: agora },
        { transaction },
      );
      return {
        id: String(revisao.id),
        expiraEm: revisao.expiraEm,
        itens: compra.linhas,
        cupom: revisao.cupom?.codigo ?? null,
        endereco: revisao.endereco,
        frete: revisao.frete,
        subtotalCentavos: revisao.subtotalCentavos,
        descontoCentavos: revisao.descontoCentavos,
        totalCentavos: revisao.totalCentavos,
        subtotal: revisao.subtotalCentavos / 100,
        desconto: revisao.descontoCentavos / 100,
        total: revisao.totalCentavos / 100,
      };
    });
  }

  async function confirmar(contexto, usuario, { resumoId, chave }) {
    return banco.transaction(async (transaction) => {
      const cliente = await bloquearConta(contexto, usuario, transaction);
      const escopo = "u:" + cliente.id;
      const chaveHash = hash(chave);
      const requisicaoHash = hash(JSON.stringify(["criar-pedido", resumoId]));
      const anterior = await IdempotenciaPedido.findOne({
        where: { escopo, chaveHash },
        transaction,
      });
      if (anterior) {
        if (anterior.requisicaoHash !== requisicaoHash) {
          throw conflito(
            "idempotencia-conflito",
            "A chave já foi usada para outra confirmação.",
          );
        }
        return { resultado: anterior.resultado, repeticao: true };
      }

      const revisao = await RevisaoCheckout.findOne({
        where: { id: resumoId },
        transaction,
        include: [
          {
            model: Carrinho,
            as: "carrinho",
            attributes: [],
            required: true,
            where: { usuarioId: cliente.id },
          },
          { association: "cotacao", attributes: ["expiraEm"] },
        ],
      });
      if (!revisao)
        throw new ErroAplicacao(
          404,
          "recurso-inexistente",
          "Revisão não encontrada.",
        );
      if (revisao.consumidaEm || !revisao.frete) throw revisaoExpirada();
      if (revisao.cotacao.expiraEm <= new Date()) {
        throw conflito(
          "cotacao-expirada",
          "A cotação venceu. Calcule o frete novamente.",
        );
      }
      if (revisao.expiraEm <= new Date()) throw revisaoExpirada();
      const { compra, snapshot } = await preparar(
        contexto,
        {
          enderecoId: revisao.endereco.id,
          endereco: revisao.endereco,
          cotacaoId: revisao.cotacaoId,
          codigoFrete: revisao.codigoFrete,
        },
        transaction,
        revisao,
      );
      const agora = new Date();
      if (revisao.expiraEm <= agora || snapshot.expiraEm <= agora)
        throw revisaoExpirada();
      const pedido = await pedidos.criar(
        cliente,
        compra,
        snapshot,
        agora,
        transaction,
      );
      await revisao.update({ consumidaEm: agora }, { transaction });
      const carrinho = await carrinhos.finalizarCompra(
        compra.carrinho,
        compra.itens,
        transaction,
      );
      const resultado = { pedido, carrinho };
      await IdempotenciaPedido.create(
        {
          escopo,
          chaveHash,
          requisicaoHash,
          pedidoId: pedido.id,
          resultado,
          expiraEm: new Date(agora.getTime() + RETENCAO_CHAVE_MS),
        },
        { transaction },
      );
      return { resultado, repeticao: false };
    });
  }

  return { revisar, confirmar };
}

module.exports = criarServicoCheckout;
