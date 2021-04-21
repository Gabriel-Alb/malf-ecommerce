const { createHash } = require("crypto");
const { Op } = require("sequelize");
const { PROVEDOR } = require("./mercado-pago");

function criarServicoNotificacoes(EventoPagamento, buscarAviso, aplicar, escopoProvedor, legado) {
  const emExecucao = new Map();
  const filtro = () => ({
    provedor: PROVEDOR,
    tipo: "notificacao",
    aplicadoEm: null,
    dados: { [Op.contains]: { verificado: true } },
    escopoProvedor: legado ? { [Op.or]: [escopoProvedor, null] } : escopoProvedor,
    [Op.or]: [{ tentarApos: null }, { tentarApos: { [Op.lte]: new Date() } }],
  });

  async function registrar(aviso, confirmados) {
    const referencia = confirmados?.[0]?.referencia;
    const estados = confirmados?.map(
      ({ id, atualizado, situacao, reembolsado }) => [
        id,
        atualizado,
        situacao,
        reembolsado,
      ],
    );
    const chave = createHash("sha256")
      .update(
        JSON.stringify([escopoProvedor, aviso.recurso, aviso.id, aviso.assinatura || estados]),
      )
      .digest("hex");
    const [evento] = await EventoPagamento.findOrCreate({
      where: { provedor: PROVEDOR, eventoExterno: "aviso:" + chave },
      defaults: {
        tipo: "notificacao",
        escopoProvedor,
        dados: {
          recurso: aviso.recurso,
          id: aviso.id,
          referencia,
          verificado: true,
        },
      },
    });
    return evento;
  }

  async function processar(evento, dados) {
    const chave = String(evento.id);
    if (emExecucao.has(chave)) return emExecucao.get(chave);
    const execucao = (async () => {
      for (const pagamento of dados ?? (await buscarAviso(evento.dados)))
        await aplicar(pagamento);
      await evento.update({ aplicadoEm: new Date(), tentarApos: null });
    })();
    emExecucao.set(chave, execucao);
    try {
      await execucao;
    } catch (erro) {
      await EventoPagamento.update(
        { tentarApos: new Date(Date.now() + 60000) },
        { where: { id: evento.id, aplicadoEm: null } },
      );
      throw erro;
    } finally {
      emExecucao.delete(chave);
    }
  }

  async function receber(aviso) {
    if (aviso.assinatura) {
      await registrar(aviso);
      return;
    }

    const dados = await buscarAviso(aviso);
    for (const divergente of dados.filter(({ divergencia }) => divergencia))
      await aplicar(divergente);
    const confirmados = dados.filter(({ divergencia }) => !divergencia);
    if (confirmados.length) {
      const evento = await registrar(aviso, confirmados);
      if (!evento.aplicadoEm) await processar(evento, confirmados);
      else for (const pagamento of confirmados) await aplicar(pagamento);
    }
  }

  return { filtro, processar, receber };
}

module.exports = criarServicoNotificacoes;
