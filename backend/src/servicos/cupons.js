const { Op } = require("sequelize");
const ErroAplicacao = require("../utilitarios/erros");
const {
  identificador,
  invalidar,
  paginacao,
} = require("../validacoes/produtos");
const { validarCupom } = require("../validacoes/cupons");

function criarServicoCupons(banco) {
  const { Cupom, Pedido, RegistroAuditoria } = banco.models;

  async function consultar(valor, opcoes) {
    const id = identificador(valor);
    const cupom = id && (await Cupom.findByPk(id, opcoes));
    if (!cupom)
      throw new ErroAplicacao(
        404,
        "recurso-inexistente",
        "Cupom não encontrado.",
      );
    return cupom;
  }

  async function listar(consulta) {
    const { pagina, porPagina } = paginacao(consulta, 20);
    const { rows, count } = await Cupom.findAndCountAll({
      order: [
        ["codigo", "ASC"],
        ["id", "ASC"],
      ],
      limit: porPagina,
      offset: (pagina - 1) * porPagina,
    });
    return { itens: rows, pagina, porPagina, total: count };
  }

  const comprometidos = (cupomId, opcoes, usuarioId) =>
    Pedido.count({
      ...opcoes,
      where: {
        cupomId,
        situacao: "aguardando-pagamento",
        ...(usuarioId ? { usuarioId } : {}),
      },
    });

  async function salvar(id, dados, usuarioId) {
    const atributos = validarCupom(dados);
    return banco.transaction(async (transacao) => {
      const opcoes = { transaction: transacao };
      const anterior =
        id == null
          ? null
          : await consultar(id, { ...opcoes, lock: transacao.LOCK.UPDATE });
      if (
        anterior &&
        atributos.maximoUsos !== null &&
        atributos.maximoUsos <
          anterior.usos + (await comprometidos(anterior.id, opcoes))
      ) {
        invalidar(
          "maximoUsos",
          "O limite deve comportar os usos confirmados e comprometidos.",
        );
      }
      const antes = anterior?.toJSON();
      const cupom = anterior
        ? await anterior.update(atributos, opcoes)
        : await Cupom.create(atributos, opcoes);
      await RegistroAuditoria.create(
        {
          usuarioId,
          acao: anterior ? "cupom-atualizado" : "cupom-criado",
          tipoRecurso: "cupom",
          recursoId: String(cupom.id),
          detalhes: { antes: antes || null, depois: atributos },
        },
        opcoes,
      );
      return cupom;
    });
  }

  async function avaliar(
    cupom,
    subtotalCentavos,
    usuarioId,
    opcoes,
    agora = new Date(),
  ) {
    if (!cupom?.ativo) return { motivo: "Cupom inválido ou inativo." };
    if (cupom.iniciaEm && cupom.iniciaEm > agora)
      return { motivo: "Este cupom ainda não está vigente." };
    if (cupom.expiraEm && cupom.expiraEm <= agora)
      return { motivo: "Este cupom expirou." };
    if (subtotalCentavos <= 0 || subtotalCentavos < cupom.minimoCentavos)
      return {
        motivo: "O carrinho não atingiu o valor mínimo para este cupom.",
      };
    if (
      cupom.maximoUsos !== null &&
      cupom.usos + (await comprometidos(cupom.id, opcoes)) >= cupom.maximoUsos
    )
      return { motivo: "Este cupom atingiu o limite de utilizações." };
    if (usuarioId && cupom.maximoUsosPorCliente !== null) {
      const usos = await Pedido.count({
        ...opcoes,
        where: {
          cupomId: cupom.id,
          usuarioId,
          [Op.or]: [
            { "$pagamento.cupom_consolidado_em$": { [Op.ne]: null } },
            {
              "$pagamento.situacao$": "aprovado",
              "$pagamento.provedor$": null,
            },
            { situacao: "aguardando-pagamento" },
          ],
        },
        include: [{ association: "pagamento", required: true, attributes: [] }],
      });
      if (usos >= cupom.maximoUsosPorCliente)
        return {
          motivo: "Sua conta atingiu o limite de utilizações deste cupom.",
        };
    }
    const desconto =
      cupom.descontoCentavos ??
      Number(
        (BigInt(subtotalCentavos) * BigInt(cupom.percentualPontosBase) +
          5000n) /
          10000n,
      );
    return {
      descontoCentavos: Math.min(subtotalCentavos, desconto),
      provisoria: !usuarioId && cupom.maximoUsosPorCliente !== null,
    };
  }

  return { consultar, listar, salvar, avaliar };
}

module.exports = criarServicoCupons;
