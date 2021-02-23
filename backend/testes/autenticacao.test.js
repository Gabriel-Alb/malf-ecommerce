const { createHash, randomBytes } = require("crypto");
const { Op, QueryTypes } = require("sequelize");
const { criarProcessadorEmails } = require("../src/servicos/notificacoes-email");
const bcrypt = require("bcrypt");
const requisitar = require("supertest");
const criarAplicacao = require("../src/aplicacao");
const { conectarBanco } = require("../src/configuracoes/banco");
const { lerAmbiente } = require("../src/configuracoes/ambiente");
const { ArmazenamentoSessoes } = require("../src/configuracoes/sessao");
const definirModelos = require("../src/modelos/indice");
const criarPrimeiroAdministrador = require("../scripts/criar-administrador");

const BASE = "/api/v1";
const AUTENTICACAO = BASE + "/autenticacao";
const CONTA = BASE + "/usuarios/me";
const PAINEL = BASE + "/administracao/painel";
const executarIntegracao =
  process.env.BANCO_TESTE_EXECUTAR === "true" ? describe : describe.skip;
const senha = randomBytes(12).toString("hex");
const novaSenha = randomBytes(12).toString("hex");
const marcador = randomBytes(8).toString("hex");
const email = (rotulo) => rotulo + "-" + marcador + "@example.test";
const dadosConta = (rotulo) => ({
  nome: "Pessoa de Teste",
  email: email(rotulo),
  senha,
});
const extrairCookie = (resposta) =>
  resposta.headers["set-cookie"][0].split(";")[0];
const extrairId = (cookie) =>
  decodeURIComponent(cookie.split("=")[1]).slice(2).split(".")[0];

executarIntegracao("Autenticação convencional com PostgreSQL isolado", () => {
  const mensagens = [];
  const transporteEmail = {
    async enviar(mensagem) {
      mensagens.push(mensagem);
      return { estado: "aceito" };
    },
  };
  const ambiente = lerAmbiente({
    AMBIENTE: "teste",
    SESSAO_SEGREDO: randomBytes(32).toString("hex"),
    PROXY_LOCAL: "true",
  });
  let banco;
  let Usuario;
  let TokenUsuario;
  let aplicacao;
  const sessoes = new Set();
  const drenar = () => criarProcessadorEmails(banco, ambiente, transporteEmail).processarFila();
  let proximoIp = 10;

  function montar() {
    const armazenamentoSessao = new ArmazenamentoSessoes(
      banco,
      ambiente.duracaoSessao,
    );
    return criarAplicacao({
      ambiente,
      armazenamentoSessao,
      banco,
      transporteEmail,
    });
  }

  beforeAll(async () => {
    banco = conectarBanco("teste");
    await banco.authenticate();
    const modelos = definirModelos(banco);
    Usuario = modelos.Usuario;
    TokenUsuario = modelos.TokenUsuario;
    aplicacao = montar();
  });

  afterAll(async () => {
    if (!banco) return;
    try {
      await drenar();
      if (Usuario)
        await Usuario.destroy({
          where: { email: { [Op.like]: "%-" + marcador + "@example.test" } },
        });
      if (sessoes.size)
        await banco.models.Sessao.destroy({ where: { id: [...sessoes] } });
    } finally {
      await banco.close();
    }
  });

  async function agirComo(
    navegador,
    metodo,
    rota,
    dados,
    ip = "192.0.2." + proximoIp++,
  ) {
    const {
      body: { csrf },
      headers,
    } = await navegador.get(AUTENTICACAO + "/csrf").expect(200);
    if (headers["set-cookie"])
      sessoes.add(extrairId(headers["set-cookie"][0].split(";")[0]));
    return navegador[metodo](rota)
      .set("Origin", ambiente.urlFrontend)
      .set("X-CSRF-Token", csrf)
      .set("X-Forwarded-For", ip)
      .send(dados);
  }

  async function cadastrar(rotulo, navegador = requisitar.agent(aplicacao)) {
    const dados = dadosConta(rotulo);
    expect(
      (await agirComo(navegador, "post", AUTENTICACAO + "/cadastro", dados))
        .status,
    ).toBe(201);
    return dados;
  }

  async function entrar(navegador, dados) {
    const resposta = await agirComo(
      navegador,
      "post",
      AUTENTICACAO + "/entrar",
      dados,
    );
    expect(resposta.status).toBe(200);
    sessoes.add(extrairId(extrairCookie(resposta)));
    return resposta;
  }

  async function lerCodigo(destinatario, rota, quantidade = 1) {
    for (let tentativa = 0; tentativa < 100; tentativa += 1) {
      await drenar();
      const links = mensagens.filter(
        (mensagem) =>
          mensagem.destinatario === destinatario &&
          mensagem.texto.includes(rota + "?codigo="),
      );
      if (links.length >= quantidade)
        return links[quantidade - 1].texto.match(/codigo=([a-f0-9]{64})/)[1];
      await new Promise((resolver) => setTimeout(resolver, 20));
    }
    throw new Error("Mensagem de teste indisponível.");
  }

  async function conferirAvisoDeSenha(destinatario) {
    await drenar();
    const avisos = mensagens.filter((m) => m.destinatario === destinatario && m.assunto === "Sua senha foi alterada | MALF");
    expect(avisos).toHaveLength(1);
    expect(avisos[0].texto).not.toMatch(/codigo=|[a-f0-9]{24}/);
  }

  test("descarta códigos pendentes substituídos e mantém a verificação explícita", async () => {
    const navegador = requisitar.agent(aplicacao);
    const dados = await cadastrar("inspecao", navegador);
    const { body } = await entrar(navegador, dados);
    const { id } = body.sessao;
    await agirComo(navegador, "post", AUTENTICACAO + "/verificacao/reenviar");
    const pendentes = await banco.query("SELECT conteudo FROM fila_emails WHERE chave LIKE $chave AND estado = 'pendente'", {
      bind: { chave: "verificacao-email:" + id + ":%" }, type: QueryTypes.SELECT,
    });
    expect(pendentes).toHaveLength(2);
    expect(pendentes.every(({ conteudo }) => Buffer.isBuffer(conteudo) && !conteudo.includes(dados.email))).toBe(true);
    const codigo = await lerCodigo(dados.email, "/verificar-email");
    await navegador.get(AUTENTICACAO + "/verificacao").query({ codigo }).expect(404);
    expect(await Usuario.findByPk(id)).toMatchObject({ emailVerificadoEm: null });
    expect((await agirComo(navegador, "post", AUTENTICACAO + "/verificacao", { codigo })).status).toBe(204);
    const verificacoes = mensagens.filter((m) => m.destinatario === dados.email && m.assunto === "Verifique seu e-mail | MALF");
    expect(verificacoes).toHaveLength(1);
  });

  test("limita recuperação por endereço e reenvio por conta, mesmo mudando o IP", async () => {
    const visitante = requisitar.agent(aplicacao);
    const emailAusente = email("limite-recuperacao");
    for (let i = 0; i < 5; i++) {
      expect((await agirComo(visitante, "post", AUTENTICACAO + "/recuperacao", { email: emailAusente })).status).toBe(204);
    }
    const limitada = await agirComo(visitante, "post", AUTENTICACAO + "/recuperacao", { email: emailAusente });
    expect(limitada.status).toBe(429);
    expect(Number(limitada.headers["retry-after"])).toBeGreaterThan(0);

    const navegador = requisitar.agent(aplicacao);
    const dados = await cadastrar("limite-reenvio", navegador);
    await entrar(navegador, dados);
    for (let i = 0; i < 4; i++) {
      expect((await agirComo(navegador, "post", AUTENTICACAO + "/verificacao/reenviar")).status).toBe(204);
    }
    expect((await agirComo(navegador, "post", AUTENTICACAO + "/verificacao/reenviar")).status).toBe(429);
    await lerCodigo(dados.email, "/verificar-email");
    expect(mensagens.filter((m) => m.destinatario === dados.email && m.assunto === "Verifique seu e-mail | MALF")).toHaveLength(1);
  });

  test("cadastra, normaliza e guarda somente o hash da senha e ignora elevação de perfil", async () => {
    const dados = dadosConta("cadastro");
    const resposta = await agirComo(
      requisitar.agent(aplicacao),
      "post",
      AUTENTICACAO + "/cadastro",
      {
        ...dados,
        email: " " + dados.email.toUpperCase() + " ",
        confirmacaoSenha: senha,
        perfil: "administrador",
        emailVerificado: true,
        ativo: false,
      },
    );
    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({});
    const criada = await Usuario.unscoped().findOne({
      where: { email: dados.email },
    });
    expect(criada).toMatchObject({
      nome: dados.nome,
      perfil: "cliente",
      emailVerificadoEm: null,
      ativo: true,
    });
    expect(criada.criadoEm).toBeInstanceOf(Date);
    expect(criada.senhaHash).not.toBe(senha);
    await expect(bcrypt.compare(senha, criada.senhaHash)).resolves.toBe(true);
    const codigo = await lerCodigo(dados.email, "/verificar-email");
    expect(
      (await TokenUsuario.findOne({ where: { usuarioId: criada.id } }))
        .codigoHash,
    ).toBe(createHash("sha256").update(codigo).digest("hex"));
  });

  test("rejeita dados inválidos e senha acima do limite do bcrypt em bytes", async () => {
    const dados = {
      nome: " ",
      email: "incorreto",
      senha: "á".repeat(37),
      confirmacaoSenha: "outra",
    };
    const resposta = await agirComo(
      requisitar.agent(aplicacao),
      "post",
      AUTENTICACAO + "/cadastro",
      dados,
    );
    expect(resposta.status).toBe(422);
    expect(Object.keys(resposta.body.erro.campos).sort()).toEqual([
      "confirmacaoSenha",
      "email",
      "nome",
      "senha",
    ]);
  });

  test("cadastros concorrentes duplicados mantêm uma única conta, sem revelar o conflito", async () => {
    const dados = dadosConta("duplicado");
    const respostas = await Promise.all(
      [1, 2].map(() =>
        agirComo(
          requisitar.agent(aplicacao),
          "post",
          AUTENTICACAO + "/cadastro",
          dados,
        ),
      ),
    );
    expect(respostas.map(({ status, body }) => [status, body])).toEqual([
      [201, {}],
      [201, {}],
    ]);
    expect(await Usuario.count({ where: { email: dados.email } })).toBe(1);
    await drenar();
    expect(mensagens.filter((mensagem) => mensagem.destinatario === dados.email).map(({ assunto }) => assunto))
      .toEqual(["Boas-vindas à MALF", "Verifique seu e-mail | MALF"]);
  });

  test("login regenera identificador e CSRF, persiste entre instâncias e revoga no logout", async () => {
    const navegador = requisitar.agent(aplicacao);
    const dados = await cadastrar("sessao", navegador);
    const sessaoAnonima = await navegador.get(AUTENTICACAO + "/csrf");
    const autenticada = await entrar(navegador, dados);
    const antigo = extrairCookie(sessaoAnonima);
    const atual = extrairCookie(autenticada);
    expect(atual).not.toBe(antigo);
    expect(autenticada.body.sessao).toEqual({
      id: expect.any(String),
      nome: dados.nome,
      email: dados.email,
      perfil: "cliente",
      emailVerificado: false,
    });
    expect((await navegador.get(AUTENTICACAO + "/csrf")).body.csrf).not.toBe(
      sessaoAnonima.body.csrf,
    );
    const outraInstancia = requisitar(montar());
    expect(
      (await outraInstancia.get(CONTA).set("Cookie", atual).expect(200)).body,
    ).toEqual(autenticada.body.sessao);
    await outraInstancia.get(CONTA).set("Cookie", antigo).expect(401);
    expect(
      (await agirComo(navegador, "post", AUTENTICACAO + "/sair")).status,
    ).toBe(204);
    await outraInstancia.get(CONTA).set("Cookie", atual).expect(401);
    expect(
      (await banco.models.Sessao.findByPk(extrairId(atual))).dados,
    ).toBeNull();
  });

  test("credenciais incorretas, conta inexistente e conta inativa têm o mesmo erro", async () => {
    const navegador = requisitar.agent(aplicacao);
    const dados = await cadastrar("inativa", navegador);
    const cookie = extrairCookie(await entrar(navegador, dados));
    await Usuario.update({ ativo: false }, { where: { email: dados.email } });
    await requisitar(aplicacao).get(CONTA).set("Cookie", cookie).expect(401);
    const respostas = [];
    for (const tentativa of [
      { email: dados.email, senha: novaSenha },
      dados,
      { email: email("desconhecido"), senha },
    ]) {
      const resposta = await agirComo(
        navegador,
        "post",
        AUTENTICACAO + "/entrar",
        tentativa,
      );
      expect(resposta.status).toBe(401);
      respostas.push(resposta.body);
    }
    expect(respostas[0]).toEqual(respostas[1]);
    expect(respostas[0]).toEqual(respostas[2]);
  });

  test("expira a sessão na leitura e impede mutações com CSRF de sessão anterior", async () => {
    const navegador = requisitar.agent(aplicacao);
    const dados = await cadastrar("expiracao", navegador);
    await entrar(navegador, dados);
    const desafio = await navegador.get(AUTENTICACAO + "/csrf");
    const id = extrairId(extrairCookie(desafio));
    await banco.models.Sessao.update(
      { expiraEm: new Date(Date.now() - 1000) },
      { where: { id } },
    );
    await navegador.get(CONTA).expect(401);
    const visitante = await navegador.get(AUTENTICACAO + "/sessao").expect(200);
    expect(visitante.body.sessao).toBeNull();
    await navegador
      .post(AUTENTICACAO + "/entrar")
      .send(dados)
      .set("Origin", ambiente.urlFrontend)
      .set("X-CSRF-Token", desafio.body.csrf)
      .expect(403);
  });

  test("recuperação tem resposta uniforme e consome um token uma única vez em concorrência", async () => {
    const primeiro = requisitar.agent(aplicacao);
    const segundo = requisitar.agent(aplicacao);
    const visitante = requisitar.agent(aplicacao);
    const dados = await cadastrar("recuperacao", primeiro);
    await entrar(primeiro, dados);
    await entrar(segundo, dados);
    for (const destino of [dados.email, email("ausente")]) {
      const resposta = await agirComo(
        visitante,
        "post",
        AUTENTICACAO + "/recuperacao",
        { email: destino },
      );
      expect([resposta.status, resposta.text]).toEqual([204, ""]);
    }
    const codigo = await lerCodigo(dados.email, "/redefinir-senha");
    expect(
      mensagens.some((mensagem) => mensagem.destinatario === email("ausente")),
    ).toBe(false);
    const token = { codigo, senha: novaSenha };
    const concorrentes = [visitante, requisitar.agent(aplicacao)];
    const respostas = await Promise.all(
      concorrentes.map((navegador) =>
        agirComo(navegador, "post", AUTENTICACAO + "/redefinicao", token),
      ),
    );
    expect(respostas.map(({ status }) => status).sort()).toEqual([204, 422]);
    expect(
      (await agirComo(visitante, "post", AUTENTICACAO + "/redefinicao", token))
        .status,
    ).toBe(422);
    await primeiro.get(CONTA).expect(401);
    await segundo.get(CONTA).expect(401);
    expect(
      (await agirComo(visitante, "post", AUTENTICACAO + "/entrar", dados))
        .status,
    ).toBe(401);
    await entrar(visitante, { ...dados, senha: novaSenha });
    await conferirAvisoDeSenha(dados.email);
  });

  test("reenvia a verificação e restringe o uso à finalidade e ao prazo do token", async () => {
    const navegador = requisitar.agent(aplicacao);
    const dados = await cadastrar("verificacao", navegador);
    await entrar(navegador, dados);
    const anterior = await lerCodigo(dados.email, "/verificar-email");
    expect(
      (
        await agirComo(
          navegador,
          "post",
          AUTENTICACAO + "/verificacao/reenviar",
        )
      ).status,
    ).toBe(204);
    const expirado = await lerCodigo(dados.email, "/verificar-email", 2);
    expect(
      (
        await agirComo(navegador, "post", AUTENTICACAO + "/verificacao", {
          codigo: anterior,
        })
      ).status,
    ).toBe(422);
    await TokenUsuario.update(
      {
        criadoEm: new Date(Date.now() - 120000),
        expiraEm: new Date(Date.now() - 60000),
      },
      {
        where: {
          codigoHash: createHash("sha256").update(expirado).digest("hex"),
        },
      },
    );
    expect(
      (
        await agirComo(navegador, "post", AUTENTICACAO + "/verificacao", {
          codigo: expirado,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await agirComo(
          navegador,
          "post",
          AUTENTICACAO + "/verificacao/reenviar",
        )
      ).status,
    ).toBe(204);
    const valido = await lerCodigo(dados.email, "/verificar-email", 3);
    expect(
      (
        await agirComo(navegador, "post", AUTENTICACAO + "/redefinicao", {
          codigo: valido,
          senha: novaSenha,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await agirComo(navegador, "post", AUTENTICACAO + "/verificacao", {
          codigo: valido,
        })
      ).status,
    ).toBe(204);
    expect((await navegador.get(CONTA).expect(200)).body.emailVerificado).toBe(
      true,
    );
    expect(
      (
        await agirComo(navegador, "post", AUTENTICACAO + "/verificacao", {
          codigo: valido,
        })
      ).status,
    ).toBe(422);
  });

  test("altera a própria senha com confirmação da senha atual e encerra todas as sessões", async () => {
    const primeiro = requisitar.agent(aplicacao);
    const segundo = requisitar.agent(aplicacao);
    const dados = await cadastrar("troca", primeiro);
    await entrar(primeiro, dados);
    await entrar(segundo, dados);
    const anterior = await agirComo(primeiro, "patch", CONTA + "/senha", {
      senhaAtual: novaSenha,
      senha: novaSenha,
    });
    expect(anterior.status).toBe(422);
    const atualizado = await agirComo(primeiro, "patch", CONTA + "/senha", {
      senhaAtual: senha,
      senha: novaSenha,
      confirmacaoSenha: novaSenha,
    });
    expect(atualizado.status).toBe(204);
    await primeiro.get(CONTA).expect(401);
    await segundo.get(CONTA).expect(401);
    await entrar(primeiro, { ...dados, senha: novaSenha });
    await conferirAvisoDeSenha(dados.email);
  });

  test("perfil só pode consultar e editar a própria conta e apenas os campos permitidos", async () => {
    const navegador = requisitar.agent(aplicacao);
    const dados = await cadastrar("titular", navegador);
    const outraConta = await cadastrar("outro");
    await entrar(navegador, dados);
    const outroUsuario = await Usuario.findOne({
      where: { email: outraConta.email },
    });
    await navegador.get(BASE + "/usuarios/" + outroUsuario.id).expect(404);
    const resposta = await agirComo(navegador, "patch", CONTA, {
      id: outroUsuario.id,
      email: outraConta.email,
      perfil: "administrador",
      nome: "Nome atualizado",
    });
    expect(resposta.status).toBe(200);
    expect(resposta.body).toMatchObject({
      nome: "Nome atualizado",
      email: dados.email,
      perfil: "cliente",
    });
    expect((await outroUsuario.reload()).nome).toBe(outraConta.nome);
    await navegador
      .patch(CONTA)
      .set("Origin", ambiente.urlFrontend)
      .send({ nome: "Sem CSRF" })
      .expect(403);
  });

  test("administração responde 401 e 403, aceita administrador e revoga após alteração de perfil", async () => {
    const navegador = requisitar.agent(aplicacao);
    await navegador.get(PAINEL).expect(401);
    const cliente = await cadastrar("permissoes", navegador);
    await entrar(navegador, cliente);
    await navegador.get(PAINEL).expect(403);
    await navegador.post(BASE + "/administracao/produtos").expect(403);
    const administrador = dadosConta("admin");
    const conta = await criarPrimeiroAdministrador(banco, administrador);
    await expect(
      criarPrimeiroAdministrador(banco, dadosConta("segundo-admin")),
    ).rejects.toThrow("Já existe");
    await entrar(navegador, administrador);
    const resposta = await navegador.get(PAINEL).expect(200);
    expect(resposta.body).toMatchObject({
      indicadores: expect.any(Object),
      vendasRecentes: [],
      notificacoesRecentes: [],
    });
    await conta.update({ perfil: "cliente" });
    await navegador.get(PAINEL).expect(401);
    await entrar(navegador, administrador);
    await navegador.get(PAINEL).expect(403);
  });

  test("limita tentativas por conta entre instâncias sem consultar existência", async () => {
    const navegadores = [
      requisitar.agent(aplicacao),
      requisitar.agent(montar()),
    ];
    const dados = { email: email("limitado"), senha };
    for (let tentativa = 0; tentativa < 6; tentativa += 1) {
      const resposta = await agirComo(
        navegadores[tentativa % 2],
        "post",
        AUTENTICACAO + "/entrar",
        dados,
      );
      expect(resposta.status).toBe(401);
    }
    const resposta = await agirComo(
      navegadores[1],
      "post",
      AUTENTICACAO + "/entrar",
      dados,
    );
    expect(resposta.status).toBe(429);
    expect(Number(resposta.headers["retry-after"])).toBeGreaterThan(0);
    expect(resposta.body.erro.codigo).toBe("limite-requisicoes");
  });
});
