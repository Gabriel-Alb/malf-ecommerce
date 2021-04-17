const { executarIntegracao } = require("./apoio/carrinho");
const { prepararPagamentos, avisoAssinado } = require("./apoio/mercado-pago");
const {
  executarComBloqueio,
  iniciarRotinasFinanceiras,
} = require("../src/servicos/rotinas-financeiras");

executarIntegracao("Rotinas financeiras no PostgreSQL", () => {
  const loja = prepararPagamentos({ MERCADO_PAGO_PROTOCOLO: "webhook" });

  test("serializa execuções concorrentes sem transação aberta e libera o bloqueio após falha", async () => {
    let liberar, avisar;
    const espera = new Promise((resolve) => {
      liberar = resolve;
    });
    const entrou = new Promise((resolve) => {
      avisar = resolve;
    });
    const primeira = executarComBloqueio(loja.banco, 1, async () => {
      avisar();
      await espera;
      throw new Error("Falha controlada");
    });
    try {
      await entrou;
      await expect(
        executarComBloqueio(loja.banco, 1, () => "duplicada"),
      ).resolves.toBeUndefined();
      await expect(
        executarComBloqueio(loja.banco, 2, () => "independente"),
      ).resolves.toBe("independente");
    } finally {
      liberar();
      await expect(primeira).rejects.toThrow("Falha controlada");
    }
    await expect(
      executarComBloqueio(loja.banco, 1, () => "retomada"),
    ).resolves.toBe("retomada");
  });

  test("agenda novos ciclos e expira um pedido que venceu depois da inicialização", async () => {
    const p = await loja.pedido();
    const parar = iniciarRotinasFinanceiras(loja.banco, {
      ...loja.ambiente,
      rotinasFinanceiras: { expiracaoMs: 25, reconciliacaoMs: 0 },
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 100));
      await loja.expirarReserva(p.pedido.id);
      let situacao;
      for (let tentativa = 0; tentativa < 30; tentativa++) {
        situacao = (await p.detalhe().expect(200)).body.situacao;
        if (situacao === "expirado") break;
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      expect(situacao).toBe("expirado");
    } finally {
      await parar();
    }
  });

  test("reprocessa falha temporária verificada e expira reservas e compromissos uma vez", async () => {
    const cupom = await loja.cupom({ maximoUsos: 1 });
    const vencido = await loja.pedido({ cupom });
    await loja.expirarReserva(vencido.pedido.id);
    const p = await loja.pedido();
    const remoto = loja.mp.registrar(await p.abrir(), "approved");
    loja.mp.aoConsultar = () => {
      throw new Error("Serviço temporariamente indisponível");
    };
    await avisoAssinado(loja.app, remoto.id).expect(200);
    expect(await loja.pagamentos().processarAvisos()).toEqual({ avisos: 0, erros: 1 });
    expect((await p.registro()).situacao).toBe("pendente");
    loja.mp.aoConsultar = null;
    expect(await loja.pagamentos().processarAvisos()).toEqual({ avisos: 0, erros: 0 });
    await loja.modelos.EventoPagamento.update(
      { tentarApos: new Date(0) },
      { where: { tipo: "notificacao", aplicadoEm: null } },
    );
    const [expirados, conciliados] = await Promise.all([
      Promise.all([loja.pedidos().expirar(), loja.pedidos().expirar()]),
      loja.pagamentos().reconciliar(),
    ]);
    expect(expirados.reduce((soma, total) => soma + total, 0)).toBe(1);
    expect(conciliados).toMatchObject({ avisos: 1, erros: 0 });
    expect((await p.registro()).situacao).toBe("aprovado");
    expect((await vencido.detalhe()).body.situacao).toBe("expirado");
    expect((await cupom.reload()).usos).toBe(0);
    expect(await vencido.compra.variacao.reload()).toMatchObject({
      estoque: 5,
      reservado: 1,
    });
  });
});
