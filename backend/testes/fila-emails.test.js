const { randomBytes } = require("crypto");
const { QueryTypes } = require("sequelize");
const { conectarBanco } = require("../src/configuracoes/banco");
const definirModelos = require("../src/modelos/indice");
const { criarServicoEmails, criarProcessadorEmails, TIPOS_EMAIL } = require("../src/servicos/notificacoes-email");
const { EMAILS_POS_VENDA } = require("../src/servicos/modelos-email");
const { executarIntegracao } = require("./apoio/carrinho");

executarIntegracao("Fila persistente de e-mails em PostgreSQL", () => {
  const ambiente = { nome: "teste", urlFrontend: "https://loja.example.test", segredo: "configuracao-ficticia-da-fila" };
  const log = { error: jest.fn() };
  const prefixo = randomBytes(8).toString("hex");
  const chaves = [];
  let banco;
  let transporte;
  let emails;
  let processador;

  beforeAll(() => {
    banco = conectarBanco("teste");
    definirModelos(banco);
  });
  beforeEach(() => {
    transporte = { enviar: jest.fn().mockResolvedValue({ estado: "aceito" }) };
    emails = criarServicoEmails(banco, ambiente, transporte);
    processador = criarProcessadorEmails(banco, ambiente, transporte, log);
    log.error.mockClear();
  });
  afterAll(async () => {
    if (!banco) return;
    try {
      await banco.query("DELETE FROM fila_emails WHERE chave LIKE $prefixo", { bind: { prefixo: TIPOS_EMAIL.PEDIDO + ":" + prefixo + "%" } });
    } finally {
      await banco.close();
    }
  });

  function pedido(indice) {
    return { id: prefixo + indice, numero: "MALF-" + indice, totalCentavos: 12000,
      cliente: { nome: "Cliente de teste", email: "fila@example.test" } };
  }

  async function enfileirar(indice) {
    chaves.push(TIPOS_EMAIL.PEDIDO + ":" + pedido(indice).id);
    await banco.transaction((t) => emails.pedido(TIPOS_EMAIL.PEDIDO, pedido(indice), t));
  }

  async function registros() {
    return banco.query("SELECT * FROM fila_emails WHERE chave IN (:chaves) ORDER BY id",
      { replacements: { chaves }, type: QueryTypes.SELECT });
  }

  test("enfileira atomicamente e ignora o evento repetido, com um único envio concorrente", async () => {
    await expect(banco.transaction(async (t) => {
      await emails.pedido(TIPOS_EMAIL.PEDIDO, pedido("revertido"), t);
      throw new Error("reversão de teste");
    })).rejects.toThrow("reversão de teste");
    chaves.push(TIPOS_EMAIL.PEDIDO + ":" + pedido("revertido").id);
    await Promise.all([enfileirar("unico"), enfileirar("unico")]);
    const [pendente] = await registros();
    expect(pendente).toMatchObject({ estado: "pendente", tentativas: 0 });
    expect(Buffer.isBuffer(pendente.conteudo)).toBe(true);
    expect(pendente.conteudo.includes("fila@example.test")).toBe(false);
    expect(await registros()).toHaveLength(1);
    await Promise.all([processador.processarFila(), processador.processarFila()]);
    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    const [aceito] = await registros();
    expect(aceito).toMatchObject({ estado: "aceito", tentativas: 1, conteudo: null });
  });

  test("confirma o pós-venda após commit, envia uma mensagem e verifica a titularidade do e-mail", async () => {
    const { Usuario } = banco.models;
    const usuario = await Usuario.create({
      nome: "Cliente do pós-venda", email: prefixo + "@example.test", emailVerificadoEm: new Date(),
    });
    const solicitacao = { id: prefixo + "-pos-venda" };
    const pedidoRelacionado = { usuarioId: usuario.id, numero: "MALF-123" };
    const chavesPosVenda = [
      EMAILS_POS_VENDA.solicitada, EMAILS_POS_VENDA.aprovada, EMAILS_POS_VENDA.reembolsada,
    ].map((tipo) => tipo + ":" + solicitacao.id);
    chaves.push(...chavesPosVenda);
    try {
      await expect(banco.transaction(async (transaction) => {
        await emails.posVenda(solicitacao, pedidoRelacionado, usuario, "aprovada", transaction);
        throw new Error("operação revertida");
      })).rejects.toThrow("operação revertida");
      const registrar = () => banco.transaction((transaction) =>
        emails.posVenda(solicitacao, pedidoRelacionado, usuario, "solicitada", transaction));
      await Promise.all([registrar(), registrar()]);
      await processador.processarFila();
      expect(transporte.enviar).toHaveBeenCalledTimes(1);
      expect(transporte.enviar.mock.calls[0][0]).toMatchObject({
        destinatario: usuario.email,
        assunto: "Solicitação recebida | MALF",
        texto: expect.stringContaining("/#/conta/pos-venda/" + solicitacao.id),
      });
      await banco.transaction((transaction) =>
        emails.posVenda(solicitacao, pedidoRelacionado, usuario, "reembolsada", transaction));
      await usuario.update({ emailVerificadoEm: null });
      await processador.processarFila();
      expect(transporte.enviar).toHaveBeenCalledTimes(1);
      const resultado = (await registros()).filter(({ chave }) => chavesPosVenda.includes(chave));
      expect(resultado.map(({ estado }) => estado)).toEqual(["aceito", "descartado"]);
    } finally {
      await banco.query("DELETE FROM fila_emails WHERE chave IN (:chavesPosVenda)", {
        replacements: { chavesPosVenda },
      });
      await usuario.destroy();
    }
  });

  test("adiciona espera limitada e retoma após indisponibilidade transitória", async () => {
    await enfileirar("retry");
    transporte.enviar.mockResolvedValueOnce({ estado: "temporario", codigo: "http-429", esperaMs: 120000 });
    await processador.processarFila();
    let registro = (await registros()).find(({ chave }) => chave.endsWith("retry"));
    expect(registro).toMatchObject({ estado: "pendente", tentativas: 1, codigo_falha: "http-429" });
    expect(registro.proxima_tentativa_em.getTime() - Date.now()).toBeGreaterThan(100000);
    await processador.processarFila();
    expect(transporte.enviar).toHaveBeenCalledTimes(1);
    await banco.query("UPDATE fila_emails SET proxima_tentativa_em = now() WHERE id = $id", { bind: { id: registro.id } });
    await criarProcessadorEmails(banco, ambiente, transporte, log).processarFila();
    registro = (await registros()).find(({ chave }) => chave.endsWith("retry"));
    expect(registro).toMatchObject({ estado: "aceito", tentativas: 2, conteudo: null });
  });

  test("encerra falhas transitórias recorrentes ao atingir o limite", async () => {
    await enfileirar("limite");
    transporte.enviar.mockResolvedValue({ estado: "temporario", codigo: "http-503" });
    const chave = TIPOS_EMAIL.PEDIDO + ":" + pedido("limite").id;
    for (let i = 0; i < 4; i++) {
      await processador.processarFila();
      await banco.query("UPDATE fila_emails SET proxima_tentativa_em = now() WHERE chave = $chave", { bind: { chave } });
    }
    await processador.processarFila();
    const atual = (await registros()).find((r) => r.chave === chave);
    expect(atual).toMatchObject({ estado: "falha", tentativas: 4, codigo_falha: "http-503", conteudo: null });
    expect(transporte.enviar).toHaveBeenCalledTimes(4);
  });

  test("falhas permanentes, respostas ambíguas e execução interrompida não são reenviadas nem vazam dados", async () => {
    await enfileirar("recusa");
    await enfileirar("incerto");
    await enfileirar("nao-autorizado");
    await enfileirar("erro-500");
    await enfileirar("interrompido");
    await banco.query("UPDATE fila_emails SET estado = 'processando', tentativas = 1, reservado_ate = now() - interval '1 minute' WHERE chave = $chave",
      { bind: { chave: TIPOS_EMAIL.PEDIDO + ":" + pedido("interrompido").id } });
    transporte.enviar.mockResolvedValueOnce({ estado: "falha", codigo: "http-403" })
      .mockRejectedValueOnce(new Error("destinatario=segredo@example.test Bearer SG.chave"))
      .mockResolvedValueOnce({ estado: "falha", codigo: "destinatario-nao-autorizado" })
      .mockResolvedValueOnce({ estado: "incerto", codigo: "http-500" });
    await processador.processarFila();
    await processador.processarFila();
    const recentes = (await registros()).slice(-5);
    expect(recentes.map(({ estado, codigo_falha }) => [estado, codigo_falha])).toEqual([
      ["falha", "http-403"], ["incerto", "falha-transporte"], ["falha", "destinatario-nao-autorizado"],
      ["incerto", "http-500"], ["incerto", "processamento-interrompido"],
    ]);
    expect(recentes.every(({ conteudo }) => conteudo === null)).toBe(true);
    expect(transporte.enviar).toHaveBeenCalledTimes(4);
    expect(JSON.stringify(log.error.mock.calls)).not.toMatch(/segredo@example|Bearer|SG\.chave/);
  });
});
