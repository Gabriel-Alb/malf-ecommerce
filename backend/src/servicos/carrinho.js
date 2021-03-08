const { Op } = require("sequelize");
const { saldoLivre, bloquearEstoque } = require("./estoque");
const { LIMITE_QUANTIDADE, invalidar } = require("../validacoes/produtos");
const { sessaoObrigatoria } = require("../intermediarios/autenticacao");
const ErroAplicacao = require("../utilitarios/erros");

const LIMITE_LINHAS = 100;
const OFERTA = {
  association: "produto",
  include: [
    "categoria",
    { association: "imagens", required: false, where: { posicao: 0 } },
  ],
};

function erroEstoque(disponivel) {
  return new ErroAplicacao(
    409,
    "estoque-alterado",
    disponivel
      ? "Estoque disponível para esta opção: " + disponivel + "."
      : "Esta opção está indisponível.",
  );
}

function produtoVisivel(produto) {
  return (
    produto.ativo &&
    produto.publicado &&
    produto.categoria.ativo &&
    !produto.excluidoEm
  );
}

function disponivel(variacao) {
  return produtoVisivel(variacao.produto) &&
    variacao.ativo &&
    !variacao.retiradaEm
    ? Math.min(LIMITE_QUANTIDADE, saldoLivre(variacao))
    : 0;
}

function precoAtual(variacao) {
  return variacao.precoCentavos ?? variacao.produto.precoCentavos;
}

function descrever(variacao) {
  const cor = variacao.cor ?? variacao.produto.cor;
  return [variacao.produto.nome, cor, variacao.tamanho]
    .filter(Boolean)
    .join(" · ");
}

function montarLinha(item) {
  const { variacao, quantidade } = item;
  const { produto } = variacao;
  const visivel = produtoVisivel(produto);
  const [foto] = produto.imagens;
  const precoCentavos = precoAtual(variacao);
  const saldo = disponivel(variacao);
  const subtotalCentavos = quantidade <= saldo ? quantidade * precoCentavos : 0;
  return {
    linhaId: String(item.id),
    variacaoId: String(variacao.id),
    tamanho: variacao.tamanho,
    cor: variacao.cor ?? produto.cor,
    quantidade,
    disponivel: saldo,
    precoCentavos,
    preco: precoCentavos / 100,
    subtotalCentavos,
    subtotal: subtotalCentavos / 100,
    produto: {
      id: String(produto.id),
      nome: produto.nome,
      sku: produto.sku,
      categoria: produto.categoriaId,
      ativo: Boolean(visivel),
      cor: produto.cor,
      preco: produto.precoCentavos / 100,
      imagem: visivel ? foto?.endereco || "" : "",
      textoAlternativoImagem: foto?.textoAlternativo || produto.nome,
    },
  };
}

function subtotalDos(itens) {
  return itens.reduce((total, item) => total + item.subtotalCentavos, 0);
}

function criarServicoCarrinho(banco, cupons) {
  const { Carrinho, ItemCarrinho, VariacaoProduto, Produto, Cupom, Sessao } =
    banco.models;

  async function buscar(titular, transacao, criar = false, bloquear = false) {
    const where = { ...titular, encerradoEm: null };
    const opcoes = {
      where,
      transaction: transacao,
      ...(bloquear ? { lock: transacao.LOCK.UPDATE } : {}),
    };
    const atual = await Carrinho.findOne(opcoes);
    if (atual || !criar) return atual;
    // A unicidade parcial resolve a primeira criação concorrente na mesma transação.
    if (titular.usuarioId) {
      await banco.query(
        "INSERT INTO carrinhos (usuario_id) VALUES ($id) ON CONFLICT (usuario_id) WHERE encerrado_em IS NULL DO NOTHING",
        { bind: { id: titular.usuarioId }, transaction: transacao },
      );
    } else {
      await banco.query(
        "INSERT INTO carrinhos (navegador_hash) VALUES ($id) ON CONFLICT (navegador_hash) WHERE encerrado_em IS NULL DO NOTHING",
        { bind: { id: titular.navegadorHash }, transaction: transacao },
      );
    }
    return Carrinho.findOne(opcoes);
  }

  function lerItens(ids, opcoes) {
    return ItemCarrinho.findAll({
      ...opcoes,
      where: { carrinhoId: ids },
      order: [["id", "ASC"]],
      include: [{ association: "variacao", include: [OFERTA] }],
    });
  }

  async function validarSessao({ sessaoId }, transacao) {
    // A revogação ou rotação espera as gravações iniciadas com a sessão ativa.
    const sessao =
      sessaoId &&
      (await Sessao.findOne({
        attributes: ["id"],
        transaction: transacao,
        lock: transacao.LOCK.SHARE,
        where: {
          id: sessaoId,
          revogadoEm: null,
          expiraEm: { [Op.gt]: new Date() },
        },
      }));
    if (!sessao) throw sessaoObrigatoria();
  }

  async function avaliarCupom(id, subtotal, titular, opcoes) {
    if (!id) return {};
    const cupom = await Cupom.findByPk(id, opcoes);
    return {
      cupom,
      ...(await cupons.avaliar(cupom, subtotal, titular.usuarioId, opcoes)),
    };
  }

  function avisarPrecos(itens, avisos) {
    for (const item of itens) {
      if (
        item.precoCentavos !== null &&
        item.precoCentavos !== precoAtual(item.variacao) &&
        disponivel(item.variacao)
      ) {
        avisos.push(
          "O preço de " + descrever(item.variacao) + " foi atualizado.",
        );
      }
    }
  }

  async function finalizar(
    carrinho,
    itens,
    contexto,
    { gravar = false, avisos = [], candidato, alterado = gravar } = {},
  ) {
    const { titular, opcoes } = contexto;
    avisarPrecos(itens, avisos);
    const linhas = itens.map(montarLinha);
    const subtotalCentavos = subtotalDos(linhas);
    let avaliacao = await avaliarCupom(
      carrinho?.cupomId,
      subtotalCentavos,
      titular,
      opcoes,
    );
    if (avaliacao.motivo) avisos.push(avaliacao.motivo);
    if (candidato && candidato !== carrinho.cupomId) {
      if (avaliacao.cupom && !avaliacao.motivo) {
        avisos.push("O cupom da sua conta foi mantido.");
      } else {
        avaliacao = await avaliarCupom(
          candidato,
          subtotalCentavos,
          titular,
          opcoes,
        );
        if (avaliacao.motivo) avisos.push(avaliacao.motivo);
      }
    }
    const cupom = avaliacao.motivo ? null : avaliacao.cupom;
    if (avaliacao.provisoria)
      avisos.push(
        "O limite por cliente será conferido ao entrar na sua conta.",
      );
    if (gravar && carrinho) {
      for (const item of itens) {
        const precoCentavos = precoAtual(item.variacao);
        if (item.precoCentavos !== precoCentavos) {
          await item.update({ precoCentavos }, opcoes);
          alterado = true;
        }
      }
      if (alterado || carrinho.cupomId !== (cupom?.id ?? null)) {
        await carrinho.update(
          { cupomId: cupom?.id ?? null, versao: carrinho.versao + 1 },
          opcoes,
        );
      }
    }
    const descontoCentavos = cupom ? avaliacao.descontoCentavos : 0;
    const totalCentavos = subtotalCentavos - descontoCentavos;
    return {
      itens: linhas,
      cupom: cupom?.codigo ?? null,
      avisos: [...new Set(avisos)],
      quantidadeItens: linhas.reduce(
        (total, linha) => total + linha.quantidade,
        0,
      ),
      subtotalCentavos,
      descontoCentavos,
      totalCentavos,
      subtotal: subtotalCentavos / 100,
      desconto: descontoCentavos / 100,
      total: totalCentavos / 100,
    };
  }

  async function consultar(contexto) {
    return banco.transaction(async (transacao) => {
      const opcoes = { transaction: transacao };
      const carrinho = await buscar(contexto.titular, transacao);
      const itens = carrinho ? await lerItens([carrinho.id], opcoes) : [];
      const resumo = await finalizar(carrinho, itens, { ...contexto, opcoes });
      if (contexto.origem) {
        resumo.sincronizacaoPendente = Boolean(
          await buscar({ navegadorHash: contexto.origem }, transacao),
        );
      }
      return resumo;
    });
  }

  async function alterar(contexto, operacao, criar = false) {
    return banco.transaction(async (transacao) => {
      const opcoes = { transaction: transacao };
      await validarSessao(contexto, transacao);
      const carrinho = await buscar(contexto.titular, transacao, criar, true);
      const itens = carrinho ? await lerItens([carrinho.id], opcoes) : [];
      await operacao(carrinho, itens, opcoes);
      return finalizar(
        carrinho,
        itens,
        { ...contexto, opcoes },
        { gravar: true },
      );
    });
  }

  function conferirQuantidade(itens, item, quantidade, variacao) {
    const saldo = disponivel(variacao);
    if (quantidade > saldo) throw erroEstoque(saldo);
    if (!item && itens.length >= LIMITE_LINHAS)
      invalidar("quantidade", "O carrinho aceita até 100 opções diferentes.");
    const total = itens.reduce(
      (soma, linha) => soma + (linha === item ? 0 : linha.quantidade),
      quantidade,
    );
    if (total > LIMITE_QUANTIDADE)
      invalidar("quantidade", "O carrinho aceita até 999.999 unidades.");
  }

  function adicionar(contexto, { produtoId, tamanho, variacaoId, quantidade }) {
    return alterar(
      contexto,
      async (carrinho, itens, opcoes) => {
        const where = {
          produtoId,
          tamanho,
          ...(variacaoId ? { id: variacaoId } : { cor: null }),
        };
        const variacao = await VariacaoProduto.findOne({
          ...opcoes,
          where,
          include: [OFERTA],
          order: [
            ["retiradaEm", "DESC NULLS FIRST"],
            ["id", "ASC"],
          ],
        });
        if (!variacao) {
          const produto = await Produto.findByPk(produtoId, {
            ...opcoes,
            include: ["categoria"],
          });
          if (!produto)
            throw new ErroAplicacao(
              404,
              "recurso-inexistente",
              "Produto não encontrado.",
            );
          if (!produtoVisivel(produto)) throw erroEstoque(0);
          invalidar(
            "variacaoId",
            "Selecione uma opção correspondente ao produto e ao tamanho.",
          );
        }
        const existente = itens.find((item) => item.variacaoId === variacao.id);
        const unidades = (existente?.quantidade || 0) + quantidade;
        conferirQuantidade(itens, existente, unidades, variacao);
        if (existente) {
          existente.variacao = variacao;
          await existente.update({ quantidade: unidades }, opcoes);
        } else {
          const item = await ItemCarrinho.create(
            {
              carrinhoId: carrinho.id,
              variacaoId: variacao.id,
              quantidade,
              precoCentavos: precoAtual(variacao),
            },
            opcoes,
          );
          item.variacao = variacao;
          itens.push(item);
        }
      },
      true,
    );
  }

  function acharLinha(itens, id) {
    const item = itens.find((linha) => String(linha.id) === id);
    if (!item)
      throw new ErroAplicacao(
        404,
        "recurso-inexistente",
        "Item do carrinho não encontrado.",
      );
    return item;
  }

  function atualizar(contexto, id, quantidade) {
    return alterar(contexto, async (carrinho, itens, opcoes) => {
      const item = acharLinha(itens, id);
      conferirQuantidade(itens, item, quantidade, item.variacao);
      await item.update({ quantidade }, opcoes);
    });
  }

  function remover(contexto, id) {
    return alterar(contexto, async (carrinho, itens, opcoes) => {
      const item = acharLinha(itens, id);
      await item.destroy(opcoes);
      itens.splice(itens.indexOf(item), 1);
    });
  }

  function limpar(contexto) {
    return alterar(contexto, async (carrinho, itens, opcoes) => {
      if (!carrinho) return;
      await ItemCarrinho.destroy({
        ...opcoes,
        where: { carrinhoId: carrinho.id },
      });
      carrinho.cupomId = null;
      itens.length = 0;
    });
  }

  function aplicarCupom(contexto, codigo) {
    return alterar(contexto, async (carrinho, itens, opcoes) => {
      const cupom = await Cupom.findOne({ ...opcoes, where: { codigo } });
      const subtotal = subtotalDos(itens.map(montarLinha));
      const avaliacao = await cupons.avaliar(
        cupom,
        subtotal,
        contexto.titular.usuarioId,
        opcoes,
      );
      if (avaliacao.motivo)
        throw new ErroAplicacao(422, "cupom-invalido", avaliacao.motivo, {
          codigo: avaliacao.motivo,
        });
      if (carrinho.cupomId && carrinho.cupomId !== cupom.id) {
        const anterior = await avaliarCupom(
          carrinho.cupomId,
          subtotal,
          contexto.titular,
          opcoes,
        );
        if (!anterior.motivo)
          throw new ErroAplicacao(
            409,
            "cupom-ja-aplicado",
            "Remova o cupom aplicado antes de adicionar outro.",
          );
      }
      carrinho.cupomId = cupom.id;
    });
  }

  function removerCupom(contexto) {
    return alterar(contexto, (carrinho) => {
      if (carrinho) carrinho.cupomId = null;
    });
  }

  async function mesclar(carrinho, itens, visitantes, avisos, opcoes) {
    const daConta = new Set(itens.map((item) => item.variacaoId));
    const porVariacao = new Map(
      visitantes.map((item) => [item.variacaoId, item]),
    );
    let unidades = 0;
    const resultado = [];
    // Linhas da conta mantêm prioridade quando o carrinho atinge seus limites.
    for (const linha of [
      ...itens,
      ...visitantes.filter((item) => !daConta.has(item.variacaoId)),
    ]) {
      const naConta = linha.carrinhoId === carrinho.id;
      const visitante = naConta && porVariacao.get(linha.variacaoId);
      const solicitada = linha.quantidade + (visitante?.quantidade || 0);
      const aceita =
        resultado.length >= LIMITE_LINHAS
          ? 0
          : Math.min(
              solicitada,
              disponivel(linha.variacao),
              LIMITE_QUANTIDADE - unidades,
            );
      if (aceita !== solicitada) {
        avisos.push(
          descrever(linha.variacao) +
            (aceita
              ? " teve a quantidade ajustada para " + aceita + "."
              : " foi removido durante a sincronização."),
        );
      }
      if (!aceita) {
        if (naConta) await linha.destroy(opcoes);
        continue;
      }
      const item = naConta
        ? linha
        : await ItemCarrinho.create(
            {
              carrinhoId: carrinho.id,
              variacaoId: linha.variacaoId,
              quantidade: aceita,
              precoCentavos: linha.precoCentavos,
            },
            opcoes,
          );
      item.variacao = linha.variacao;
      if (naConta && aceita !== linha.quantidade)
        await linha.update({ quantidade: aceita }, opcoes);
      resultado.push(item);
      unidades += aceita;
    }
    return resultado;
  }

  async function sincronizar(contexto) {
    return banco.transaction(async (transacao) => {
      const opcoes = { transaction: transacao };
      await validarSessao(contexto, transacao);
      const origem = contexto.origem && { navegadorHash: contexto.origem };
      const temVisitante = origem && (await buscar(origem, transacao));
      const carrinho = await buscar(
        contexto.titular,
        transacao,
        Boolean(temVisitante),
        true,
      );
      const visitante =
        temVisitante && (await buscar(origem, transacao, false, true));
      if (!visitante) {
        const itens = carrinho ? await lerItens([carrinho.id], opcoes) : [];
        return finalizar(
          carrinho,
          itens,
          { ...contexto, opcoes },
          { gravar: true, alterado: false },
        );
      }
      const linhas = await lerItens([carrinho.id, visitante.id], opcoes);
      const itens = linhas.filter((linha) => linha.carrinhoId === carrinho.id);
      const visitantes = linhas.filter(
        (linha) => linha.carrinhoId === visitante.id,
      );
      const avisos = [];
      avisarPrecos(visitantes, avisos);
      const resultado = await mesclar(
        carrinho,
        itens,
        visitantes,
        avisos,
        opcoes,
      );
      const resumo = await finalizar(
        carrinho,
        resultado,
        { ...contexto, opcoes },
        {
          gravar: true,
          avisos,
          candidato: visitante.cupomId,
        },
      );
      await ItemCarrinho.destroy({
        ...opcoes,
        where: { carrinhoId: visitante.id },
      });
      await visitante.update(
        { encerradoEm: new Date(), cupomId: null },
        opcoes,
      );
      return resumo;
    });
  }

  async function consultarParaFrete(contexto, dados, transaction) {
    await validarSessao(contexto, transaction);
    if (dados.produtoId) {
      const variacoes = await VariacaoProduto.findAll({
        transaction,
        where: {
          produtoId: dados.produtoId,
          ...(dados.variacaoId ? { id: dados.variacaoId } : {}),
          ...(dados.tamanho ? { tamanho: dados.tamanho } : {}),
        },
        include: [OFERTA],
        order: [["id", "ASC"]],
      });
      const oferta = variacoes.find((variacao) => disponivel(variacao) > 0);
      if (!oferta) throw erroEstoque(0);
      if (!dados.variacaoId && oferta.cor !== null)
        invalidar(
          "variacaoId",
          "Selecione a cor e o tamanho para calcular o frete.",
        );
      return { itens: [{ variacao: oferta, quantidade: 1 }], carrinho: null };
    }
    const carrinho = await buscar(contexto.titular, transaction, false, true);
    const itens = carrinho
      ? await lerItens([carrinho.id], { transaction })
      : [];
    if (!itens.length)
      invalidar(
        "carrinho",
        "Adicione produtos ao carrinho para calcular o frete.",
      );
    const indisponivel = itens.find(
      ({ quantidade, variacao }) => quantidade > disponivel(variacao),
    );
    if (indisponivel) throw erroEstoque(disponivel(indisponivel.variacao));
    return { carrinho, itens };
  }

  async function consultarParaCompra(contexto, transaction, revisao) {
    const carrinho = await buscar(contexto.titular, transaction, false, true);
    if (revisao && (!carrinho || carrinho.id !== revisao.carrinhoId)) {
      throw new ErroAplicacao(
        409,
        "carrinho-alterado",
        "O carrinho mudou. Confira os itens e revise a compra novamente.",
      );
    }
    const opcoes = { transaction };
    const anteriores = carrinho ? await lerItens([carrinho.id], opcoes) : [];
    if (!anteriores.length) {
      if (revisao)
        throw new ErroAplicacao(
          409,
          "carrinho-alterado",
          "O carrinho mudou. Confira os itens e revise a compra novamente.",
        );
      invalidar("carrinho", "Adicione produtos ao carrinho para continuar.");
    }
    const categorias = [
      ...new Set(
        anteriores.map(({ variacao }) => variacao.produto.categoriaId),
      ),
    ];
    await banco.models.Categoria.findAll({
      where: { id: categorias },
      order: [["id", "ASC"]],
      transaction,
      lock: transaction.LOCK.SHARE,
    });
    const estoque = await bloquearEstoque(
      banco,
      anteriores.map(({ variacao }) => variacao),
      transaction,
    );
    const itens = await lerItens([carrinho.id], opcoes);
    for (const item of itens) {
      const saldo = disponivel(item.variacao);
      if (
        !categorias.includes(item.variacao.produto.categoriaId) ||
        item.quantidade > saldo
      )
        throw erroEstoque(saldo);
    }
    return { carrinho, itens, linhas: itens.map(montarLinha), estoque };
  }

  async function finalizarCompra(carrinho, itens, transaction) {
    await ItemCarrinho.destroy({
      where: { carrinhoId: carrinho.id, id: itens.map(({ id }) => id) },
      transaction,
    });
    await carrinho.update(
      { cupomId: null, versao: carrinho.versao + 1 },
      { transaction },
    );
    return finalizar(carrinho, [], {
      titular: { usuarioId: carrinho.usuarioId },
      opcoes: { transaction },
    });
  }

  function resumirParaFrete(contexto, carrinho, itens, transaction) {
    return finalizar(carrinho, itens, { ...contexto, opcoes: { transaction } });
  }

  return {
    consultar,
    adicionar,
    atualizar,
    remover,
    limpar,
    aplicarCupom,
    removerCupom,
    sincronizar,
    consultarParaFrete,
    resumirParaFrete,
    consultarParaCompra,
    finalizarCompra,
    validarSessao,
  };
}

module.exports = criarServicoCarrinho;
