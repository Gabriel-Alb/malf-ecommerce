const ErroAplicacao = require("../utilitarios/erros");
const { sessaoObrigatoria } = require("../intermediarios/autenticacao");
const { hash } = require("../validacoes/pos-venda");
const { eventosDesdePostagem } = require("./eventos-correios");
const {
  CANCELAVEIS_CLIENTE, diasDesde, motivosDisponiveis, transicoes, calcularPrecos, alocarUnidades,
} = require("./regras-pos-venda");
const { criarConsultaPosVenda, inexistente, naoElegivel } = require("./consulta-pos-venda");
const { criarEstoquePosVenda, validarSubstituicao } = require("./estoque-pos-venda");

const ordemCronologica = (agora, entrega, descoberta) => {
  const data = new Date(descoberta + "T12:00:00.000Z");
  return diasDesde(entrega, data) >= 0 && diasDesde(data, agora) >= 0 && diasDesde(data, agora) <= 90;
};

function conflito(codigo, mensagem) {
  return new ErroAplicacao(409, codigo, mensagem);
}

function validarRepeticao(registro, requisicaoHash) {
  if (registro && registro.requisicaoHash !== requisicaoHash)
    throw conflito("chave-reutilizada", "Use uma nova chave para uma operação diferente.");
  return Boolean(registro);
}

function exigirAdministrador(usuario) {
  if (usuario?.perfil !== "administrador")
    throw new ErroAplicacao(403, "permissao-insuficiente", "Acesso restrito à administração.");
}

function criarServicoPosVenda(banco, { financeiro, emails, correios, politica = {} } = {}) {
  const {
    Pedido, Pagamento, Usuario, VariacaoProduto, Produto, SolicitacaoPosVenda,
    ItemSolicitacaoPosVenda, HistoricoPosVenda,
  } = banco.models;
  const diasComercial = politica.diasTrocaComercial || 0;
  const consulta = criarConsultaPosVenda(banco, diasComercial);
  const estoque = criarEstoquePosVenda(banco);

  async function validarSessao(usuario, transaction, administrativo = false) {
    const conta = await Usuario.findByPk(usuario.id, { transaction, lock: transaction.LOCK.NO_KEY_UPDATE });
    if (!conta?.ativo || conta.versaoSessao !== usuario.versaoSessao)
      throw sessaoObrigatoria();
    if (administrativo) exigirAdministrador(conta);
    return conta;
  }

  async function bloquearPedido(id, usuarioId, transaction) {
    const pedido = await Pedido.findOne({
      where: { id, ...(usuarioId ? { usuarioId } : {}) },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!pedido) throw inexistente();
    return pedido;
  }

  async function registrar({ solicitacao, pedido, ator, situacaoAnterior, dados, chave, requisicaoHash, transaction, cliente }) {
    await HistoricoPosVenda.create({
      solicitacaoId: solicitacao.id,
      usuarioId: ator.id,
      administrador: ator.perfil === "administrador" ? ator.nome : null,
      situacaoAnterior,
      situacao: solicitacao.situacao,
      justificativa: dados.justificativa,
      dados,
      chave,
      requisicaoHash,
    }, { transaction });
    const destinatario = cliente || (pedido.usuarioId && await Usuario.findByPk(pedido.usuarioId, { transaction }));
    if (destinatario)
      await emails?.posVenda(solicitacao, pedido, destinatario, solicitacao.situacao, transaction);
  }

  async function criar(pedidoId, usuario, dados, chave) {
    const requisicaoHash = hash(JSON.stringify(dados));
    return banco.transaction(async (transaction) => {
      const conta = await validarSessao(usuario, transaction);
      const pedido = await bloquearPedido(pedidoId, conta.id, transaction);
      const anterior = await SolicitacaoPosVenda.findOne({
        where: { pedidoId, chaveCriacao: chave },
        transaction,
      });
      if (validarRepeticao(anterior, requisicaoHash))
        return { repetida: true, detalhe: await consulta.detalhe(anterior.id, conta.id, transaction) };

      const entregueEm = await consulta.entrega(pedido, transaction);
      if (!entregueEm) throw naoElegivel();
      const agora = new Date();
      if (!motivosDisponiveis(entregueEm, agora, diasComercial).some(({ id }) => id === dados.motivo) ||
          (dados.descobertoEm && !ordemCronologica(agora, entregueEm, dados.descobertoEm)))
        throw conflito("prazo-pos-venda", "O motivo não está disponível para as datas informadas.");

      const { itens, usados } = await consulta.inventario(pedidoId, transaction);
      const precos = calcularPrecos(pedido, itens);
      const originais = new Map(itens.map((item) => [String(item.id), item]));
      const candidatos = dados.tipo === "troca" ? await VariacaoProduto.findAll({
        where: { id: dados.itens.map(({ variacaoSubstituicaoId }) => variacaoSubstituicaoId) },
        include: [{ model: Produto, as: "produto", attributes: [], where: { excluidoEm: null } }],
        transaction,
      }) : [];
      const variacoes = new Map(candidatos.map((linha) => [String(linha.id), linha]));
      let reembolsoCentavos = 0;
      const substituicoes = new Map();
      const compras = dados.itens.map((item) => {
        const original = originais.get(item.itemPedidoId);
        const consumo = usados.get(item.itemPedidoId) || {};
        if (!original || item.quantidade + (consumo.quantidade || 0) > original.quantidade)
          throw conflito("quantidade-indisponivel", "A quantidade solicitada supera a quantidade elegível para este pedido.");
        const alocacao = alocarUnidades(precos.get(item.itemPedidoId), item.quantidade, consumo);
        const variacao = variacoes.get(item.variacaoSubstituicaoId);
        if (dados.tipo === "troca") {
          const quantidade = (substituicoes.get(item.variacaoSubstituicaoId) || 0) + item.quantidade;
          validarSubstituicao(variacao, { produtoId: original.produtoId, quantidade });
          substituicoes.set(item.variacaoSubstituicaoId, quantidade);
        } else {
          reembolsoCentavos += alocacao.subtotalLiquidoCentavos + alocacao.freteCentavos;
        }
        return {
          ...item, ...alocacao, pedidoId,
          substituicao: variacao ? { tamanho: variacao.tamanho, cor: variacao.cor, sku: variacao.sku } : null,
        };
      });
      const { tipo, motivo, descobertoEm, observacoes } = dados;
      const solicitacao = await SolicitacaoPosVenda.create({
        pedidoId, tipo, motivo, descobertoEm, observacoes, reembolsoCentavos,
        situacao: "solicitada", chaveCriacao: chave, requisicaoHash,
      }, { transaction });
      await ItemSolicitacaoPosVenda.bulkCreate(
        compras.map((linha) => ({ ...linha, solicitacaoId: solicitacao.id })),
        { transaction },
      );
      await registrar({
        solicitacao, pedido, ator: conta, situacaoAnterior: null, dados: {}, chave, requisicaoHash,
        transaction, cliente: conta,
      });
      return { repetida: false, detalhe: await consulta.detalhe(solicitacao.id, conta.id, transaction) };
    });
  }

  async function movimentar(id, usuario, dados, chave, administrativo) {
    const destino = dados.situacao;
    const operacaoFinanceira = ["aguardando-reembolso", "reembolsada"].includes(destino);
    const usuarioId = administrativo ? null : usuario.id;
    if (administrativo) exigirAdministrador(usuario);
    if (operacaoFinanceira && !financeiro?.podeSolicitarEstorno(usuario))
      throw new ErroAplicacao(403, "permissao-insuficiente", "Acesso financeiro necessário.");

    const requisicaoHash = hash(JSON.stringify([administrativo, dados]));
    const primeiraLeitura = await consulta.consultar(id, usuarioId);
    let consultaFinanceira;
    if (operacaoFinanceira) {
      const registro = await HistoricoPosVenda.findOne({ where: { solicitacaoId: id, chave } });
      if (!validarRepeticao(registro, requisicaoHash)) {
        if (!transicoes(primeiraLeitura).includes(destino)) throw transicaoInvalida();
        consultaFinanceira = await financeiro.consultarEstornoPosVenda({
          pedidoId: primeiraLeitura.pedidoId, usuario, reembolsoExternoId: dados.reembolsoExternoId,
        });
      }
    }

    try {
      return await banco.transaction(async (transaction) => {
        const ator = await validarSessao(usuario, transaction, administrativo);
        if (operacaoFinanceira) await financeiro.exigirResponsavelEstorno(ator, transaction);
        const pedido = await bloquearPedido(primeiraLeitura.pedidoId, usuarioId, transaction);
        const pagamento = operacaoFinanceira && await Pagamento.findOne({
          where: { pedidoId: pedido.id },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        const solicitacao = await SolicitacaoPosVenda.findByPk(id, {
          transaction, lock: transaction.LOCK.UPDATE,
        });
        if (!solicitacao) throw inexistente();
        const registro = await HistoricoPosVenda.findOne({ where: { solicitacaoId: id, chave }, transaction });
        if (validarRepeticao(registro, requisicaoHash))
          return consulta.detalhe(id, usuarioId, transaction);
        if (!transicoes(solicitacao).includes(destino) ||
            (!administrativo && (destino !== "cancelada" || !CANCELAVEIS_CLIENTE.includes(solicitacao.situacao))))
          throw transicaoInvalida();

        const alteracao = { situacao: destino };
        const situacaoAnterior = solicitacao.situacao;
        const itens = await consulta.consultarItens(id, transaction);
        const agora = new Date();
        if (destino === "aprovada" && solicitacao.tipo === "troca") {
          await estoque.movimentarSubstituicoes(itens, "reservar", transaction);
          alteracao.reservadaEm = agora;
        }
        if (destino === "cancelada" && solicitacao.reservadaEm)
          await estoque.movimentarSubstituicoes(itens, "liberar", transaction);

        if (destino === "aguardando-postagem") {
          alteracao.instrucoes = dados.instrucoes;
          alteracao.codigoPostagem = dados.codigoPostagem;
          alteracao.rastreamentoDesde = agora;
        }
        if (["em-transito", "recebida"].includes(destino) && dados.codigoRastreamento)
          alteracao.codigoRastreamento = dados.codigoRastreamento;

        if (situacaoAnterior === "em-conferencia") {
          await estoque.conferir(itens, dados.conferencia, transaction);
          alteracao.conferidaEm = agora;
        }
        if (destino === "substituicao-enviada") {
          if (dados.codigoSubstituicao === solicitacao.codigoRastreamento)
            throw conflito("rastreamento-reutilizado", "Informe um código diferente para a substituição.");
          await estoque.movimentarSubstituicoes(itens, "enviar", transaction);
          alteracao.codigoSubstituicao = dados.codigoSubstituicao;
          alteracao.substituicaoEnviadaEm = agora;
        }
        if (operacaoFinanceira) {
          const contexto = { solicitacao, pedido, pagamento, usuario: ator, consulta: consultaFinanceira, transaction };
          if (destino === "aguardando-reembolso")
            await financeiro.solicitarEstornoPosVenda(contexto);
          else
            alteracao.reembolsoExternoId = await financeiro.confirmarEstornoPosVenda(contexto);
        }
        await solicitacao.update(alteracao, { transaction });
        await registrar({ solicitacao, pedido, ator, situacaoAnterior, dados, chave, requisicaoHash, transaction });
        return consulta.detalhe(id, usuarioId, transaction);
      });
    } catch (erro) {
      if (erro.parent?.constraint !== "solicitacoes_pos_venda_reembolso_externo_id_key") throw erro;
      throw conflito("reembolso-ja-utilizado", "O reembolso informado já está vinculado a uma solicitação.");
    }
  }

  async function rastrear(id, usuarioId, etapa) {
    const solicitacao = await consulta.consultar(id, usuarioId);
    const substituicao = etapa === "substituicao";
    const codigo = substituicao ? solicitacao.codigoSubstituicao : solicitacao.codigoRastreamento;
    if (!codigo) return { codigo: "", eventos: [] };
    const resposta = await correios.rastrear(codigo);
    const eventos = eventosDesdePostagem(resposta.eventos, substituicao ? solicitacao.conferidaEm : solicitacao.rastreamentoDesde);
    return { codigo, situacao: eventos[0]?.descricao, eventos };
  }

  return {
    criar,
    movimentar,
    rastrear,
    listar: consulta.listar,
    detalhe: consulta.detalhe,
    elegibilidade: consulta.elegibilidade,
    pedidosElegiveis: consulta.pedidosElegiveis,
  };
}

function transicaoInvalida() {
  return conflito("transicao-invalida", "Esta movimentação não é permitida no estado atual.");
}

module.exports = criarServicoPosVenda;
