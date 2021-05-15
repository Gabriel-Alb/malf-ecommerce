const ErroAplicacao = require("../utilitarios/erros");
const {
  centavos,
  enderecoCheckout,
  idNumerico,
  idPreferencia,
  indisponivel,
  rejeicaoDefinitiva,
} = require("./mercado-pago");

const RETORNOS = { success: "sucesso", failure: "falha", pending: "pendente" };

function itensPreferencia(pedido, itens) {
  const linhas = [];
  function incluir(id, title, quantity, valor) {
    if (quantity > 0 && valor > 0)
      linhas.push({
        id,
        title,
        quantity,
        unit_price: valor / 100,
        currency_id: "BRL",
      });
  }
  let bruto = 0n;
  let desconto = 0n;
  for (const item of itens) {
    const valor = BigInt(item.precoCentavos) * BigInt(item.quantidade);
    bruto += valor;
    const acumulado = pedido.subtotalCentavos
      ? (bruto * BigInt(pedido.descontoCentavos)) /
        BigInt(pedido.subtotalCentavos)
      : 0n;
    const liquido = Number(valor - (acumulado - desconto));
    desconto = acumulado;
    const unitario = Math.floor(liquido / item.quantidade);
    const resto = liquido % item.quantidade;
    incluir(String(item.id), item.nome, item.quantidade - resto, unitario);
    incluir(item.id + "-ajuste", item.nome, resto, unitario + 1);
  }
  incluir("frete", "Frete", 1, pedido.freteCentavos);
  const total = linhas.reduce(
    (soma, item) => soma + centavos(item.unit_price) * item.quantity,
    0,
  );
  if (
    bruto !== BigInt(pedido.subtotalCentavos) ||
    desconto !== BigInt(pedido.descontoCentavos) ||
    total !== pedido.totalCentavos ||
    total <= 0
  ) {
    throw new ErroAplicacao(
      409,
      "valor-pagamento-invalido",
      "O valor deste pedido não permite pagamento pelo Mercado Pago.",
    );
  }
  return linhas;
}

function enderecoDaPreferencia(valor, id, comercial) {
  const endereco = enderecoCheckout(valor);
  if (!endereco || !idPreferencia(id)) return null;
  const url = new URL(endereco);
  const ids = url.searchParams.getAll("pref_id");
  return url.hostname.startsWith(comercial ? "www." : "sandbox.") &&
    ids.length === 1 &&
    ids[0] === id
    ? endereco
    : null;
}

function criarServicoPreferencias({
  banco,
  pedidos,
  ambiente,
  mercadoPago,
  itensDoPedido,
  auditar,
  contexto,
}) {
  const config = ambiente.pagamento || {};

  function dadosPreferencia(pedido, pagamento, itens) {
    const origem = ambiente.urlBackend + "/api/v1/pagamentos/retorno/";
    const back_urls = Object.fromEntries(
      Object.entries(RETORNOS).map(([key, valor]) => [
        key,
        origem + valor + "/" + pedido.id,
      ]),
    );
    const tipos = [
      "ticket",
      "atm",
      "debit_card",
      "prepaid_card",
      "account_money",
    ];
    const { pix, parcelas } = pagamento.contextoProvedor || config;
    if (!pix) tipos.push("bank_transfer");
    const vence = pagamento.preferenciaExpiraEm.toISOString();
    return {
      external_reference: pagamento.referenciaExterna,
      items: itensPreferencia(pedido, itens),
      back_urls,
      expires: true,
      expiration_date_from: pedido.criadoEm.toISOString(),
      expiration_date_to: vence,
      ...(pix ? { date_of_expiration: vence } : {}),
      ...(config.comercial ? { auto_return: "approved" } : {}),
      ...(config.protocolo === "ipn" && config.notificacao
        ? { notification_url: config.notificacao }
        : {}),
      payment_methods: {
        excluded_payment_types: tipos.map((id) => ({ id })),
        installments: parcelas || 1,
      },
    };
  }

  function conferirPreferencia(remota, dados) {
    const id = idPreferencia(remota?.id);
    const endereco = enderecoDaPreferencia(
      config.comercial ? remota?.init_point : remota?.sandbox_init_point,
      id,
      config.comercial,
    );
    const refletidos = Array.isArray(remota?.items)
      ? new Map(remota.items.map((item) => [item?.id, item]))
      : new Map();
    const itensConferem =
      refletidos.size === dados.items.length &&
      dados.items.length === remota?.items?.length &&
      dados.items.every((item) => {
        const refletido = refletidos.get(item.id);
        return (
          refletido?.currency_id === "BRL" &&
          refletido.quantity === item.quantity &&
          centavos(refletido.unit_price) === centavos(item.unit_price)
        );
      });
    const metodos = remota?.payment_methods;
    const tipos = Array.isArray(metodos?.excluded_payment_types)
      ? new Set(metodos.excluded_payment_types.map((tipo) => tipo?.id))
      : new Set();
    if (
      (config.comercial &&
        (metodos?.installments !== dados.payment_methods.installments ||
          dados.payment_methods.excluded_payment_types.some(({ id }) => !tipos.has(id)))) ||
      !endereco ||
      remota.expires !== true ||
      remota.external_reference !== dados.external_reference ||
      idNumerico(remota.collector_id) !== config.conta ||
      Date.parse(remota.expiration_date_to) !==
        Date.parse(dados.expiration_date_to) ||
      !itensConferem
    )
      throw indisponivel();
    return { id, endereco };
  }

  async function vincularPreferencia(pedidoId, dados, remota) {
    const { id, endereco } = conferirPreferencia(remota, dados);
    return banco.transaction(async (transaction) => {
      const { pedido, pagamento } = await pedidos.reservarAlteracao(
        pedidoId,
        null,
        transaction,
      );
      if (
        pagamento.referenciaExterna !== dados.external_reference ||
        pagamento.divergencia === "preferencias-duplicadas" ||
        (pagamento.preferenciaId && pagamento.preferenciaId !== id)
      )
        throw indisponivel();
      if (
        pagamento.enderecoPagamento !== endereco ||
        !pagamento.preferenciaId ||
        !pagamento.contextoProvedor
      ) {
        const acao = pagamento.preferenciaId
          ? "preferencia-endereco-recuperado"
          : "preferencia-vinculada";
        await pagamento.update(
          {
            preferenciaId: id,
            enderecoPagamento: endereco,
            contextoProvedor: pagamento.contextoProvedor || contexto,
          },
          { transaction },
        );
        await auditar(pedido, acao, { preferenciaId: id }, transaction);
      }
    });
  }

  async function recuperarPreferencia(pedido, pagamento, preferenciaId) {
    if (pagamento.divergencia === "preferencias-duplicadas") return null;
    if (
      pagamento.contextoProvedor &&
      enderecoDaPreferencia(
        pagamento.enderecoPagamento,
        pagamento.preferenciaId,
        config.comercial,
      )
    )
      return pagamento.preferenciaId;
    let id = pagamento.preferenciaId || preferenciaId;
    if (!id) {
      const busca = await mercadoPago.buscarPreferencias(
        pagamento.referenciaExterna,
      );
      const elementos = busca?.elements;
      const total = busca?.total ?? busca?.paging?.total;
      if (
        !Array.isArray(elementos) ||
        !Number.isSafeInteger(total) ||
        total < 0 ||
        elementos.length !== Math.min(2, total)
      )
        throw indisponivel();
      if (total > 1) {
        await banco.transaction(async (transaction) => {
          const estado = await pedidos.reservarAlteracao(
            pedido.id,
            null,
            transaction,
          );
          const divergencia = "preferencias-duplicadas";
          if (
            estado.pagamento.referenciaExterna ===
              pagamento.referenciaExterna &&
            estado.pagamento.divergencia !== divergencia
          ) {
            await estado.pagamento.update({ divergencia }, { transaction });
            await auditar(
              estado.pedido,
              "pagamento-divergencia",
              { divergencia },
              transaction,
            );
          }
        });
        return null;
      }
      if (!elementos.length) return null;
      id = idPreferencia(elementos[0]?.id);
      if (!id) throw indisponivel();
    }
    const dados = dadosPreferencia(
      pedido,
      pagamento,
      await itensDoPedido(pedido.id),
    );
    const remota = await mercadoPago.consultarPreferencia(id);
    if (remota?.id !== id) throw indisponivel();
    await vincularPreferencia(pedido.id, dados, remota);
    return id;
  }

  async function criar(pedidoId, dados, usuarioId) {
    let remota;
    try {
      remota = await mercadoPago.criarPreferencia(dados);
    } catch (erro) {
      if (!rejeicaoDefinitiva(erro)) throw erro;
      await banco.transaction(async (transaction) => {
        const { pedido, pagamento } = await pedidos.reservarAlteracao(
          pedidoId,
          null,
          transaction,
        );
        if (
          pagamento.referenciaExterna !== dados.external_reference ||
          pagamento.preferenciaId ||
          pagamento.pagamentoExterno ||
          pagamento.divergencia
        )
          return;
        await pagamento.update(
          {
            provedor: null,
            referenciaExterna: null,
            preferenciaExpiraEm: null,
            contextoProvedor: null,
          },
          { transaction },
        );
        await auditar(
          pedido,
          "preferencia-rejeitada",
          { referenciaExterna: dados.external_reference, status: erro.status },
          transaction,
          usuarioId,
        );
      });
      throw indisponivel();
    }
    await vincularPreferencia(pedidoId, dados, remota);
  }

  return { criar, recuperar: recuperarPreferencia, dados: dadosPreferencia };
}

module.exports = {
  criarServicoPreferencias,
  itensPreferencia,
  enderecoDaPreferencia,
  RETORNOS,
};
