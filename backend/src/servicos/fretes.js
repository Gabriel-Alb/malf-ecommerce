const { createHash } = require("crypto");
const ErroAplicacao = require("../utilitarios/erros");
const { normalizarCep } = require("../validacoes/enderecos");

const VERSAO_ASSINATURA = 2;
const assinar = (dados) =>
  createHash("sha256").update(JSON.stringify(dados)).digest("hex");
const MEDIDAS = ["pesoGr", "comprimentoMm", "larguraMm", "alturaMm"];

function empacotar(itens, configuracao) {
  const volumes = itens.map(({ variacao, quantidade }) => {
    const origem = MEDIDAS.every((campo) => variacao[campo] == null)
      ? variacao.produto
      : variacao;
    const medidas = MEDIDAS.map((campo) => origem[campo]);
    if (!medidas.every((valor) => Number.isSafeInteger(valor) && valor > 0)) {
      throw new ErroAplicacao(
        503,
        "logistica-incompleta",
        "Há produto sem peso e dimensões cadastrados para calcular o frete.",
      );
    }
    return { medidas, quantidade };
  });
  const margem = configuracao.espessuraMm * 2;
  const pacote = {
    pesoGr: volumes.reduce(
      (total, item) => total + item.medidas[0] * item.quantidade,
      configuracao.embalagemGr,
    ),
    comprimentoCm: Math.max(
      16,
      Math.ceil(
        (Math.max(...volumes.map((item) => item.medidas[1])) + margem) / 10,
      ),
    ),
    larguraCm: Math.max(
      11,
      Math.ceil(
        (Math.max(...volumes.map((item) => item.medidas[2])) + margem) / 10,
      ),
    ),
    alturaCm: Math.max(
      2,
      Math.ceil(
        (volumes.reduce(
          (total, item) => total + item.medidas[3] * item.quantidade,
          0,
        ) +
          margem) /
          10,
      ),
    ),
  };
  const lados = [pacote.comprimentoCm, pacote.larguraCm, pacote.alturaCm];
  if (
    pacote.pesoGr > 30000 ||
    lados.some((lado) => lado > 100) ||
    lados.reduce((total, lado) => total + lado, 0) > 200
  ) {
    throw new ErroAplicacao(
      422,
      "pacote-fora-dos-limites",
      "O pacote ultrapassa os limites de envio por PAC e SEDEX.",
    );
  }
  return {
    dimensoes: {
      ...pacote,
      embalagemGr: configuracao.embalagemGr,
      espessuraMm: configuracao.espessuraMm,
    },
    volumes,
  };
}

function cotacaoExpirada() {
  return new ErroAplicacao(
    409,
    "cotacao-expirada",
    "A cotação venceu ou as condições mudaram. Calcule o frete novamente.",
  );
}

function publicar(opcao) {
  return { ...opcao, preco: opcao.precoCentavos / 100 };
}

function criarServicoFretes(banco, carrinhos, correios, configuracao) {
  const { Endereco, CotacaoFrete } = banco.models;

  async function destino(contexto, dados, transaction) {
    if (!dados.enderecoId) return { cep: dados.cep, endereco: null };
    const usuarioId = contexto.titular.usuarioId;
    const endereco =
      usuarioId &&
      (await Endereco.findOne({
        where: { id: dados.enderecoId, usuarioId },
        transaction,
        lock: transaction.LOCK.SHARE,
      }));
    if (!endereco)
      throw new ErroAplicacao(
        404,
        "recurso-inexistente",
        "Endereço não encontrado.",
      );
    if (dados.cep && endereco.cep !== dados.cep) throw cotacaoExpirada();
    return {
      cep: endereco.cep,
      endereco: [String(endereco.id), endereco.versao],
    };
  }

  async function preparar(contexto, dados, transaction, compra) {
    const { cep, endereco } = await destino(contexto, dados, transaction);
    const consulta =
      compra ||
      (await carrinhos.consultarParaFrete(contexto, dados, transaction));
    const cepOrigem = normalizarCep(configuracao.cepOrigem);
    if (
      !cepOrigem ||
      configuracao.embalagemGr == null ||
      configuracao.espessuraMm == null
    ) {
      throw new ErroAplicacao(
        503,
        "frete-sem-configuracao",
        "O frete está indisponível enquanto a loja configura a expedição.",
      );
    }
    const { itens, carrinho } = consulta;
    const { dimensoes, volumes } = empacotar(itens, configuracao);
    const composicao = itens.map(({ variacao, quantidade }, i) => ({
      produtoId: String(variacao.produtoId),
      variacaoId: String(variacao.id),
      quantidade,
      medidas: volumes[i].medidas,
    }));
    const assinatura = assinar([
      cepOrigem,
      cep,
      endereco,
      carrinho?.id,
      composicao,
      dimensoes,
    ]);
    return {
      ...consulta,
      cepOrigem,
      cepDestino: cep,
      pacote: {
        ...dimensoes,
        composicao,
        endereco,
        assinatura,
        versaoAssinatura: VERSAO_ASSINATURA,
      },
    };
  }

  function assinaturaAnterior(atual) {
    const {
      composicao,
      endereco,
      pesoGr,
      comprimentoCm,
      larguraCm,
      alturaCm,
      embalagemGr,
      espessuraMm,
    } = atual.pacote;
    const dimensoes = {
      pesoGr,
      comprimentoCm,
      larguraCm,
      alturaCm,
      embalagemGr,
      espessuraMm,
    };
    const itens = composicao.map((item, i) => {
      const { variacao } = atual.itens[i];
      return {
        ...item,
        produtoAtualizadoEm: variacao.produto.atualizadoEm,
        variacaoAtualizadaEm: variacao.atualizadoEm,
      };
    });
    return assinar([
      atual.cepOrigem,
      atual.cepDestino,
      endereco,
      atual.carrinho.id,
      atual.carrinho.versao,
      itens,
      dimensoes,
    ]);
  }

  async function cotar(contexto, dados) {
    const inicial = await banco.transaction((transaction) =>
      preparar(contexto, dados, transaction),
    );
    const opcoes = await correios.cotar(inicial);
    return banco.transaction(async (transaction) => {
      const atual = await preparar(contexto, dados, transaction);
      if (inicial.pacote.assinatura !== atual.pacote.assinatura)
        throw cotacaoExpirada();
      const expiraEm = new Date(Date.now() + configuracao.validadeMs);
      const registro = await CotacaoFrete.create(
        {
          ...(atual.carrinho
            ? {
                carrinhoId: atual.carrinho.id,
                versaoCarrinho: atual.carrinho.versao,
              }
            : {
                produtoId: dados.produtoId,
                navegadorHash: contexto.navegadorHash,
              }),
          cepOrigem: atual.cepOrigem,
          cepDestino: atual.cepDestino,
          pacote: atual.pacote,
          opcoes,
          expiraEm,
        },
        { transaction },
      );
      return {
        id: String(registro.id),
        expiraEm,
        opcoes: opcoes.map(publicar),
      };
    });
  }

  async function revalidar(contexto, dados, transaction, compra) {
    const atual = await preparar(contexto, dados, transaction, compra);
    const cotacao = await CotacaoFrete.findOne({
      where: { id: dados.cotacaoId, carrinhoId: atual.carrinho.id },
      transaction,
    });
    if (!cotacao)
      throw new ErroAplicacao(
        404,
        "recurso-inexistente",
        "Cotação não encontrada para este carrinho.",
      );
    if (cotacao.expiraEm.getTime() <= Date.now()) throw cotacaoExpirada();
    const assinatura =
      cotacao.pacote.versaoAssinatura === undefined
        ? assinaturaAnterior(atual)
        : atual.pacote.assinatura;
    if (cotacao.pacote.assinatura !== assinatura) throw cotacaoExpirada();
    const opcao = cotacao.opcoes.find(
      ({ codigo }) => codigo === dados.codigoFrete,
    );
    if (!opcao)
      throw new ErroAplicacao(
        422,
        "modalidade-invalida",
        "A modalidade escolhida não faz parte desta cotação.",
      );
    return { ...atual, cotacao, opcao };
  }

  function selecionar(contexto, dados) {
    return banco.transaction(async (transaction) => {
      const { carrinho, itens, opcao } = await revalidar(
        contexto,
        dados,
        transaction,
      );
      const resumo = await carrinhos.resumirParaFrete(
        contexto,
        carrinho,
        itens,
        transaction,
      );
      const totalCentavos = resumo.totalCentavos + opcao.precoCentavos;
      return {
        ...resumo,
        id: null,
        frete: publicar(opcao),
        totalCentavos,
        total: totalCentavos / 100,
      };
    });
  }

  return { cotar, selecionar, revalidar };
}

module.exports = criarServicoFretes;
