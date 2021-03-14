const { executarIntegracao, prepararLoja } = require("./apoio/carrinho");
const { consultarCep } = require("./apoio/provedores-frete");

const endereco = {
  destinatario: "Destinatário de teste",
  cep: "01001-000",
  rua: "Praça da Sé",
  numero: "10",
  bairro: "Sé",
  cidade: "São Paulo",
  estado: "sp",
  complemento: "1º andar",
  identificacao: "Casa",
};

executarIntegracao("endereços e CEP no PostgreSQL isolado", () => {
  const loja = prepararLoja({ provedores: { consultaCep: consultarCep } });
  const rota = "/enderecos";

  test("exige sessão, cadastra, edita, protege titularidade, aproveita o endereço principal e remove", async () => {
    const cliente = await loja.navegador();
    const outro = await loja.navegador();
    await cliente.get(rota).expect(401);
    const conta = await loja.conta();
    await cliente.entrar(conta);
    await outro.entrar(await loja.conta());
    const primeiro = (
      await cliente
        .enviar("post", rota, {
          ...endereco,
          usuarioId: "999",
          principal: false,
        })
        .expect(201)
    ).body;
    expect(primeiro).toMatchObject({
      cep: "01001000",
      estado: "SP",
      principal: true,
    });
    expect(primeiro).not.toHaveProperty("usuarioId");
    const segundo = (
      await cliente
        .enviar("post", rota, { ...endereco, identificacao: "Trabalho" })
        .expect(201)
    ).body;
    const caminho = rota + "/" + segundo.id;
    await outro.get(rota).expect(200, []);
    await outro.enviar("patch", caminho, { numero: "50" }).expect(404);
    await outro.enviar("put", caminho + "/principal").expect(404);
    await outro.enviar("delete", caminho).expect(404);
    const atualizado = (
      await cliente
        .enviar("patch", caminho, { numero: "20", complemento: "" })
        .expect(200)
    ).body;
    expect(atualizado).toMatchObject({
      numero: "20",
      complemento: null,
      rua: endereco.rua,
    });
    await cliente.enviar("put", caminho + "/principal").expect(200);
    expect(
      (await cliente.get(rota).expect(200)).body.map(({ id, principal }) => [
        id,
        principal,
      ]),
    ).toEqual([
      [segundo.id, true],
      [primeiro.id, false],
    ]);
    await cliente.enviar("delete", caminho).expect(204);
    expect((await cliente.get(rota).expect(200)).body).toEqual([
      { ...primeiro, principal: true },
    ]);
  });

  test("serializa cadastros e mudanças concorrentes de principal", async () => {
    const conta = await loja.conta();
    const agentes = await Promise.all([loja.navegador(), loja.navegador()]);
    await Promise.all(agentes.map((agente) => agente.entrar(conta)));
    const novos = await Promise.all(
      agentes.map((agente) =>
        agente.enviar("post", rota, endereco).expect(201),
      ),
    );
    expect(novos.filter(({ body }) => body.principal)).toHaveLength(1);
    await Promise.all(
      novos.map(({ body }, i) =>
        agentes[i]
          .enviar("put", rota + "/" + body.id + "/principal")
          .expect(200),
      ),
    );
    const lista = (await agentes[0].get(rota).expect(200)).body;
    expect(lista.filter((item) => item.principal)).toHaveLength(1);
    expect(
      await loja.modelos.Endereco.count({
        where: { usuarioId: conta.id, principal: true },
      }),
    ).toBe(1);
  });

  test("distingue CEP válido, inválido, inexistente e indisponibilidade com cadastro manual", async () => {
    const agente = await loja.navegador();
    await agente
      .get(rota + "/cep/01001-000")
      .expect(200, {
        cep: "01001000",
        rua: "Praça da Sé",
        bairro: "Sé",
        cidade: "São Paulo",
        estado: "SP",
      });
    expect(
      (await agente.get(rota + "/cep/0100").expect(422)).body.erro.codigo,
    ).toBe("cep-invalido");
    expect(
      (await agente.get(rota + "/cep/99999999").expect(404)).body.erro.codigo,
    ).toBe("cep-inexistente");
    expect(
      (await agente.get(rota + "/cep/99999998").expect(503)).body.erro.codigo,
    ).toBe("cep-indisponivel");
    await agente.entrar(await loja.conta());
    await agente
      .enviar("post", rota, { ...endereco, cep: "99999-998" })
      .expect(201);
  });
});
