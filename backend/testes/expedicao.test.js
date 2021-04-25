const { executarIntegracao } = require("./apoio/carrinho");
const { prepararPagamentos } = require("./apoio/mercado-pago");
const { cotacao, codigoRastreamento } = require("./apoio/provedores-frete");

executarIntegracao("Expedição", () => {
  let eventos;
  const pedidosCriados = [];
  const transporteEmail = { enviar: jest.fn() };
  const rastrear = jest.fn(async ({ Objetos }) => {
    if (!eventos) throw new Error("Indisponível");
    return "<sroxml><objeto><numero>" + Objetos + "</numero>" +
      eventos.map(([tipo, descricao, hora]) => {
        const agora = new Date(hora - 3 * 3600000);
        const data = agora.toISOString().slice(0, 10).split("-").reverse().join("/");
        return "<evento><tipo>" + tipo + "</tipo><status>01</status><data>" + data +
          "</data><hora>" + agora.toISOString().slice(11, 19) + "</hora><descricao>" +
          descricao + "</descricao></evento>";
      }).join("") + "</objeto></sroxml>";
  });
  const loja = prepararPagamentos({}, {
    transporteEmail,
    transporteCorreios: { cotar: async () => cotacao, rastrear },
  });
  beforeEach(() => { eventos = null; });
  afterEach(async () => {
    const chaves = pedidosCriados.splice(0).flatMap(id =>
      ["pedido-registrado", "pagamento-aprovado", "pedido-expedido", "rastreamento-disponivel"]
        .map(tipo => tipo + ":" + id),
    );
    if (chaves.length)
      await loja.banco.query("DELETE FROM fila_emails WHERE chave = ANY($chaves::text[])", {
        bind: { chaves },
      });
  });

  async function preparar() {
    const admin = await loja.navegador();
    const ator = await loja.conta("administrador");
    await admin.entrar(ator);
    const compra = await loja.pedido();
    const { id } = compra.pedido;
    pedidosCriados.push(id);
    const rota = "/administracao/pedidos/" + id;
    return {
      ...compra, id, admin, ator, rota,
      editar: (situacao, rastreamento) => admin.enviar("patch", rota, { situacao, rastreamento }),
      sincronizar: () => admin.enviar("post", rota + "/rastreamento"),
      async aprovar() {
        const pagamento = loja.mp.registrar(await compra.abrir(), "approved");
        await compra.reconciliar().expect(200);
        return pagamento;
      },
    };
  }

  test("valida permissões, ordena as etapas e grava postagem e e-mails uma única vez", async () => {
    const p = await preparar();
    const cliente = p.compra.navegador;
    await cliente.get("/administracao/expedicao").expect(403);
    await cliente.enviar("post", p.rota + "/rastreamento").expect(403);
    await p.editar("preparando").expect(409);
    await p.aprovar();
    const estoque = await p.compra.variacao.reload();
    expect(estoque.estoque).toBe(4);
    expect(estoque.reservado).toBe(1);
    const lista = await p.admin.get("/administracao/expedicao?situacao=aguardando-preparacao&porPagina=1&busca=" +
      p.pedido.numero).expect(200);
    expect(lista.body).toMatchObject({
      total: 1, pagina: 1, porPagina: 1,
      itens: [{ id: p.id, modalidade: "pac" }],
    });
    expect(lista.body.resumo["aguardando-preparacao"]).toBeGreaterThanOrEqual(1);
    await p.editar("enviado", codigoRastreamento).expect(409);
    await p.editar("preparando").expect(200);
    await p.editar("aguardando-envio").expect(200);
    const editar = () => p.editar("enviado", codigoRastreamento).expect(200);
    const [resposta] = await Promise.all([editar(), editar()]);
    expect(resposta.body.expedicao).toMatchObject({
      situacao: "postado", responsavelId: String(p.ator.id),
      historico: [{ tipo: "postado" }, { tipo: "embalado" }, { tipo: "preparando" }],
    });
    await p.editar("enviado", "SS458226057BR").expect(409);
    const [fila] = await loja.banco.query(
      "SELECT tipo FROM fila_emails WHERE chave IN ($postagem, $rastro) ORDER BY tipo",
      { bind: { postagem: "pedido-expedido:" + p.id, rastro: "rastreamento-disponivel:" + p.id } },
    );
    expect(fila).toHaveLength(2);
    expect(transporteEmail.enviar).not.toHaveBeenCalled();
    const publico = (await p.detalhe()).body.expedicao;
    expect(publico).toMatchObject({ situacao: "postado", codigoRastreamento });
    expect(publico.responsavelId).toBeUndefined();
    expect(publico.historico).toBeUndefined();
    await p.sincronizar().expect(503);
    expect((await p.admin.get(p.rota)).body.expedicao.historico).toHaveLength(3);

    const base = Date.now();
    eventos = [
      ["RO", "Objeto em transferência", base + 1000],
      ["BDE", "Tentativa de entrega não efetuada", base + 2000],
      ["LDI", "Atraso na entrega", base + 3000],
    ];
    const [atualizado] = await Promise.all([p.sincronizar().expect(200), p.sincronizar().expect(200)]);
    expect(atualizado.body.expedicao.situacao).toBe("transito");
    expect(atualizado.body.expedicao.historico).toHaveLength(6);
    expect(atualizado.body.expedicao.historico.slice(0, 2).map(({ tipo }) => tipo)).toEqual(["atraso", "tentativa-entrega"]);
    const ocorrencias = await p.admin.get("/administracao/expedicao?ocorrencias=sim").expect(200);
    expect(ocorrencias.body.itens).toEqual(expect.arrayContaining([expect.objectContaining({ id: p.id })]));
    eventos.push(["BDE", "Objeto devolvido ao remetente", base + 4000]);
    expect((await p.sincronizar().expect(200)).body.expedicao.situacao).toBe("devolvido");
    eventos = [["BDE", "Objeto entregue ao destinatário", base + 5000]];
    expect((await p.sincronizar().expect(200)).body.expedicao.situacao).toBe("devolvido");
    await p.editar("entregue").expect(409);
  });

  test("bloqueia estoque irregular, divergência e reversões financeiras", async () => {
    const p = await preparar();
    const pagamento = await p.aprovar();
    const registro = await p.registro();
    const { ItemPedido, ReservaEstoque } = loja.modelos;
    const item = await ItemPedido.findOne({ where: { pedidoId: p.id } });
    const reserva = await ReservaEstoque.findOne({ where: { itemPedidoId: item.id } });
    await reserva.update({ situacao: "liberada" });
    await p.editar("preparando").expect(409);
    await reserva.update({ situacao: "confirmada" });
    await registro.update({ divergencia: "valor-divergente" });
    await p.editar("preparando").expect(409);
    await registro.update({ divergencia: null });
    await p.editar("preparando").expect(200);
    await p.editar("aguardando-envio").expect(200);
    loja.ambiente.pagamento.responsaveisEstorno.push(String(p.ator.id));
    await p.admin.enviar("post", p.rota + "/pagamento/solicitacao-estorno", {
      pagamentoExterno: pagamento.id, confirmar: true,
    }).expect(202);
    expect((await p.admin.get(p.rota)).body.expedicao.bloqueio).toBe("estorno");
    await p.editar("enviado", codigoRastreamento).expect(409);
    loja.mp.atualizar(pagamento, "charged_back");
    await p.reconciliar().expect(200);
    await p.editar("enviado", codigoRastreamento).expect(409);
    expect((await p.detalhe()).body.expedicao.codigoRastreamento).toBe("");
  });

  test("reserva um rastreamento para um único pedido em postagens concorrentes", async () => {
    const codigo = "SS458226057BR";
    const primeiro = await preparar();
    const segundo = await preparar();
    for (const p of [primeiro, segundo]) {
      await p.aprovar();
      await p.editar("preparando").expect(200);
      await p.editar("aguardando-envio").expect(200);
      await p.admin.enviar("patch", p.rota, {
        situacao: "enviado", rastreamento: codigo,
        postadoEm: "2100-01-01T00:00:00.000Z",
      }).expect(409);
    }
    const resultados = await Promise.all(
      [primeiro, segundo].map(p => p.editar("enviado", codigo)),
    );
    expect(resultados.map(r => r.status).sort()).toEqual([200, 422]);
    expect(resultados.find(r => r.status === 422).body.erro.campos.rastreamento).toBeDefined();
    const vencedor = resultados.find(r => r.status === 200).body;
    const p = [primeiro, segundo].find(pedido => pedido.id === vencedor.id);
    const base = Date.now();
    eventos = [["BDE", "Objeto entregue ao destinatário", base + 1000]];
    expect((await p.sincronizar().expect(200)).body).toMatchObject({
      situacao: "entregue", expedicao: { situacao: "entregue" },
    });
    eventos = [["RO", "Objeto em transferência", base]];
    expect((await p.sincronizar().expect(200)).body.expedicao.situacao).toBe("entregue");
  });
});
