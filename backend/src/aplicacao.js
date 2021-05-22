const caminho = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { configurarSessao } = require("./configuracoes/sessao");
const { protegerCsrf } = require("./intermediarios/csrf");
const {
  consultarUsuario,
  exigirUsuario,
} = require("./intermediarios/autenticacao");
const exigirAdministrador = require("./intermediarios/permissoes");
const limitarRequisicoes = require("./intermediarios/limite-requisicoes");
const {
  rotaInexistente,
  tratarErro,
  executar,
} = require("./intermediarios/erros");
const criarControladorSocial = require("./controladores/autenticacao-social");
const criarRotasAutenticacao = require("./rotas/autenticacao");
const criarRotasUsuarios = require("./rotas/usuarios");
const criarRotasAdministracao = require("./rotas/administracao");
const criarControladorProdutos = require("./controladores/produtos");
const criarControladorCategorias = require("./controladores/categorias");
const criarServicoProdutos = require("./servicos/produtos");
const { criarServicoImagens } = require("./servicos/imagens");
const ErroAplicacao = require("./utilitarios/erros");
const { criarServicoAutenticacao } = require("./servicos/autenticacao");
const criarServicoSocial = require("./servicos/autenticacao-social");
const { criarServicoEmails } = require("./servicos/notificacoes-email");
const definirModelos = require("./modelos/indice");
const criarRotasCarrinho = require("./rotas/carrinho");
const {
  criarControladorCarrinho,
  identificarCarrinho,
} = require("./controladores/carrinho");
const criarControladorCupons = require("./controladores/cupons");
const criarServicoCarrinho = require("./servicos/carrinho");
const criarServicoCupons = require("./servicos/cupons");

const criarControladorEnderecos = require("./controladores/enderecos");
const criarControladorFretes = require("./controladores/fretes");
const criarRotasEnderecos = require("./rotas/enderecos");
const criarRotasFretes = require("./rotas/fretes");
const criarServicoCep = require("./servicos/cep");
const criarServicoCorreios = require("./servicos/correios");
const criarCorreiosApi = require("./servicos/correios-api");
const criarServicoFretes = require("./servicos/fretes");
const criarServicoCheckout = require("./servicos/checkout");
const criarServicoPedidos = require("./servicos/pedidos");
const criarControladorCheckout = require("./controladores/checkout");
const criarControladorPedidos = require("./controladores/pedidos");
const criarRotasCheckout = require("./rotas/checkout");
const criarRotasPedidos = require("./rotas/pedidos");
const criarRotasPosVenda = require("./rotas/pos-venda");
const criarServicoPosVenda = require("./servicos/pos-venda");

const { criarServicoPagamentos } = require("./servicos/pagamentos");
const criarControladorPagamentos = require("./controladores/pagamentos");
const {
  registrarNotificacao,
  registrarPagamentos,
} = require("./rotas/pagamentos");

function criarAplicacao({
  ambiente,
  armazenamentoSessao,
  banco,
  transporteEmail,
  transporteCorreios,
  consultaCep,
  transporteMercadoPago,
  transporteSocial,
}) {
  const aplicacao = express();
  const origens = new Set([ambiente.urlFrontend, ambiente.urlBackend]);
  aplicacao.disable("x-powered-by");
  aplicacao.set("query parser", "simple");
  const proxiesLocais = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
  aplicacao.set(
    "trust proxy",
    ambiente.proxyLocal &&
      ((ip, salto) => salto === 0 && proxiesLocais.has(ip)),
  );
  aplicacao.use(helmet({ hsts: ambiente.cookieSeguro ? undefined : false }));
  aplicacao.use(
    cors({
      origin: (origem, responder) => responder(null, origens.has(origem)),
      credentials: true,
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token", "Idempotency-Key"],
    }),
  );

  aplicacao.get("/api/saude", (requisicao, resposta) =>
    resposta.json({ estado: "ok" }),
  );

  const api = express.Router();
  api.use((requisicao, resposta, seguir) => {
    resposta.set("Cache-Control", "no-store");
    seguir();
  });
  const modelos =
    banco && (banco.models.Usuario ? banco.models : definirModelos(banco));
  const carregarUsuario = modelos
    ? consultarUsuario(modelos.Usuario)
    : (requisicao, resposta, seguir) => seguir();
  const limitar = (operacao) =>
    limitarRequisicoes(banco, ambiente.segredo, operacao);
  const cupons = modelos && criarServicoCupons(banco);
  const carrinhos = modelos && criarServicoCarrinho(banco, cupons);
  const emails = modelos && criarServicoEmails(banco, ambiente, transporteEmail);
  const servico = modelos && criarServicoAutenticacao(banco, modelos, emails);
  const social = criarControladorSocial(servico && criarServicoSocial(
    banco, ambiente, servico, transporteSocial,
  ), ambiente);
  // O form_post é externo. A conclusão posterior exige a sessão local e consome o desafio.
  api.post("/autenticacao/apple/retorno",
    servico ? limitar("social") : (req, res, seguir) => seguir(),
    express.urlencoded({ extended: false, limit: "12kb", parameterLimit: 8, inflate: false }),
    executar(social.prepararApple));
  const pedidos =
    modelos &&
    criarServicoPedidos(banco, {
      reservaMs: ambiente.reservaMs,
      validarSessao: carrinhos.validarSessao,
      emails,
    });
  const pagamentos =
    modelos &&
    criarServicoPagamentos(banco, pedidos, ambiente, transporteMercadoPago, emails);
  const controladorPagamentos =
    pagamentos && criarControladorPagamentos(pagamentos, ambiente);
  if (controladorPagamentos)
    registrarNotificacao(
      api,
      controladorPagamentos,
      limitar,
      express.json({ limit: "8kb", inflate: false }),
    );
  api.use(configurarSessao(ambiente, armazenamentoSessao));
  api.use((requisicao, resposta, seguir) =>
    seguir(requisicao.session ? undefined : new ErroAplicacao(
      503,
      "sessao-indisponivel",
      "A sessão está temporariamente indisponível.",
    )),
  );
  api.use(
    ["/usuarios", "/autenticacao/sair", "/autenticacao/verificacao/reenviar"],
    carregarUsuario,
    exigirUsuario,
  );
  api.use(
    "/administracao",
    carregarUsuario,
    exigirUsuario,
    exigirAdministrador,
  );
  api.use("/carrinho", carregarUsuario);
  api.use(["/checkout", "/pedidos", "/pos-venda"], carregarUsuario, exigirUsuario);
  api.post("/carrinho/sincronizacao", exigirUsuario);
  api.use(protegerCsrf(origens));
  const jsonPadrao = express.json({ limit: "100kb", inflate: false });
  const jsonComImagens = express.json({ limit: "9mb", inflate: false });
  api.use((requisicao, resposta, seguir) => {
    const produtoComImagens =
      (requisicao.method === "POST" &&
        /^\/administracao\/produtos\/?$/i.test(requisicao.path)) ||
      (requisicao.method === "PUT" &&
        /^\/administracao\/produtos\/[1-9]\d{0,18}\/?$/i.test(requisicao.path));
    return (produtoComImagens ? jsonComImagens : jsonPadrao)(
      requisicao,
      resposta,
      seguir,
    );
  });
  api.use(
    "/autenticacao",
    criarRotasAutenticacao({
      segredo: ambiente.segredo,
      servico,
      social,
      consultarUsuario: carregarUsuario,
      limitar,
    }),
  );
  if (modelos) {
    api.use(
      "/usuarios",
      criarRotasUsuarios({ Usuario: modelos.Usuario, servico, limitar }),
    );
    const imagens = criarServicoImagens(banco, ambiente);
    const produtos = criarControladorProdutos(
      criarServicoProdutos(banco, imagens),
    );
    const categorias = criarControladorCategorias(banco);
    api.get("/produtos", executar(produtos.listar(false)));
    api.get("/produtos/:id", executar(produtos.consultar(false)));
    api.get("/categorias", executar(categorias.publico));
    api.get(
      "/imagens-produtos/:nome",
      carregarUsuario,
      executar(async (requisicao, resposta, seguir) => {
        const arquivo = await imagens.consultar(
          requisicao.params.nome,
          requisicao.usuario?.perfil === "administrador",
        );
        resposta.type("jpeg").sendFile(
          caminho.basename(arquivo),
          {
            root: caminho.dirname(arquivo),
            cacheControl: false,
            dotfiles: "deny",
          },
          (erro) => {
            if (erro?.status === 404)
              return seguir(
                new ErroAplicacao(
                  404,
                  "recurso-inexistente",
                  "Imagem não encontrada.",
                ),
              );
            if (erro) return seguir(erro);
          },
        );
      }),
    );
    const carrinho = criarControladorCarrinho(carrinhos, ambiente.segredo);
    const cep = criarServicoCep({ consultar: consultaCep });
    const configuracaoCorreios = ambiente.frete?.correios;
    const correios =
      !transporteCorreios &&
      configuracaoCorreios &&
      configuracaoCorreios.modo !== "indisponivel"
        ? criarCorreiosApi(configuracaoCorreios)
        : criarServicoCorreios({
            timeout: ambiente.frete?.timeout,
            transporte: transporteCorreios,
          });
    const fretes = criarServicoFretes(
      banco,
      carrinhos,
      correios,
      ambiente.frete || {},
    );
    const contexto = (requisicao) =>
      identificarCarrinho(requisicao, ambiente.segredo);
    api.use(
      "/enderecos",
      criarRotasEnderecos(
        criarControladorEnderecos(banco, cep),
        carregarUsuario,
        limitar,
      ),
    );
    api.use(
      criarRotasFretes(
        criarControladorFretes(fretes, correios, modelos, contexto),
        carregarUsuario,
        limitar,
      ),
    );
    api.use("/carrinho", criarRotasCarrinho(carrinho, limitar));
    const controladorPedidos = criarControladorPedidos(
      pedidos,
      contexto,
      pagamentos.podeSolicitarEstorno,
      correios,
    );
    const checkout = criarControladorCheckout(
      criarServicoCheckout(banco, carrinhos, cupons, fretes, pedidos),
      contexto,
    );
    api.use("/checkout", criarRotasCheckout(checkout, limitar));
    api.use(
      "/pedidos",
      criarRotasPedidos(controladorPedidos, checkout, limitar),
    );
    api.use(criarRotasPosVenda({
      servico: criarServicoPosVenda(banco, { financeiro: pagamentos, emails, correios, politica: ambiente.posVenda }),
      limitar,
    }));
    registrarPagamentos(api, controladorPagamentos, limitar);
    api.use(
      "/administracao",
      criarRotasAdministracao(
        banco,
        produtos,
        categorias,
        criarControladorCupons(cupons),
        controladorPedidos,
        limitar,
      ),
    );
  }
  aplicacao.use("/api/v1", api);
  aplicacao.use(rotaInexistente);
  aplicacao.use(tratarErro);
  return aplicacao;
}

module.exports = criarAplicacao;
