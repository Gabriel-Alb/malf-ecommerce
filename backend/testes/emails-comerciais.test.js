const { executarIntegracao } = require("./apoio/carrinho");
const { prepararPagamentos, avisoIpn } = require("./apoio/mercado-pago");
const { codigoRastreamento } = require("./apoio/provedores-frete");
const { criarProcessadorEmails } = require("../src/servicos/notificacoes-email");

executarIntegracao("E-mails comerciais da MALF com fornecedores controlados", () => {
  const transporteEmail = { enviar: jest.fn() };
  const log = { error: jest.fn() };
  const loja = prepararPagamentos({}, { transporteEmail });

  beforeEach(() => {
    transporteEmail.enviar.mockReset().mockResolvedValue({ estado: "aceito" });
    log.error.mockClear();
  });

  const drenar = () => criarProcessadorEmails(loja.banco, loja.ambiente, transporteEmail, log).processarFila();
  const mensagens = () => transporteEmail.enviar.mock.calls.map(([mensagem]) => mensagem);
  const assuntos = () => mensagens().map(({ assunto }) => assunto);

  test("emite após cada confirmação, distingue pagamento pendente e expede uma única vez", async () => {
    const compra = await loja.compra();
    const revisao = await compra.revisarCompra();
    const chave = "idempotencia-email-comercial";
    const respostas = await Promise.all([compra.confirmar(revisao.id, chave), compra.confirmar(revisao.id, chave)]);
    expect(respostas.map(({ status }) => status).sort()).toEqual([200, 201]);
    const { pedido } = respostas[0].body;
    const rota = "/pedidos/" + pedido.id;
    expect(transporteEmail.enviar).not.toHaveBeenCalled();
    await drenar();
    expect(assuntos()).toEqual(["Pedido registrado | MALF"]);
    expect(mensagens()[0]).toMatchObject({ destinatario: compra.usuario.email, texto: expect.stringContaining(pedido.numero) });

    const { body } = await compra.navegador.enviar("post", rota + "/pagamento").expect(200);
    const preferencia = loja.mp.preferencias.get(new URL(body.endereco).searchParams.get("pref_id"));
    const remoto = loja.mp.registrar(preferencia, "pending");
    await avisoIpn(loja.app, remoto.id).expect(200);
    await drenar();
    expect(assuntos()).toHaveLength(1);

    loja.mp.atualizar(remoto, "approved", { date_approved: new Date().toISOString() });
    await Promise.all([avisoIpn(loja.app, remoto.id).expect(200), avisoIpn(loja.app, remoto.id).expect(200)]);
    await compra.navegador.get(rota).expect(200).expect(({ body }) => expect(body.situacao).toBe("pago"));
    await drenar();
    expect(assuntos()).toEqual(["Pedido registrado | MALF", "Pagamento aprovado | MALF"]);

    const painel = await loja.navegador();
    await painel.entrar(await loja.conta("administrador"));
    const atualizar = (situacao, rastreamento) => painel.enviar("patch", "/administracao" + rota, { situacao, rastreamento });
    await atualizar("preparando").expect(200);
    await atualizar("aguardando-envio").expect(200);
    await atualizar("enviado").expect(409);
    await drenar();
    expect(assuntos()).toHaveLength(2);
    await atualizar("enviado", codigoRastreamento).expect(200);
    await atualizar("enviado", codigoRastreamento).expect(200);
    await drenar();
    expect(assuntos()).toEqual(["Pedido registrado | MALF", "Pagamento aprovado | MALF", "Seu pedido foi postado | MALF", "Seu código de rastreamento | MALF"]);
    expect(mensagens()[3].texto).toContain(codigoRastreamento);
    expect(mensagens().every(({ destinatario }) => destinatario === compra.usuario.email)).toBe(true);
  });

  test("preserva pedido, pagamento e cancelamento quando o fornecedor recusa os e-mails", async () => {
    transporteEmail.enviar.mockResolvedValue({ estado: "falha", codigo: "http-400" });
    const p = await loja.pedido();
    const cancelado = await loja.pedido();
    const remota = loja.mp.registrar(await p.abrir(), "approved");
    await avisoIpn(loja.app, remota.id).expect(200);
    await Promise.all([cancelado.cancelar().expect(200), cancelado.cancelar().expect(200)]);
    expect(transporteEmail.enviar).not.toHaveBeenCalled();
    await drenar();
    await drenar();
    expect(assuntos()).toEqual(["Pedido registrado | MALF", "Pedido registrado | MALF", "Pagamento aprovado | MALF", "Pedido cancelado | MALF"]);
    expect(log.error).toHaveBeenCalledTimes(4);
    expect(await p.registro()).toMatchObject({ situacao: "aprovado" });
    expect((await p.detalhe().expect(200)).body.situacao).toBe("pago");
    expect((await cancelado.detalhe().expect(200)).body.situacao).toBe("cancelado");
  });
});
