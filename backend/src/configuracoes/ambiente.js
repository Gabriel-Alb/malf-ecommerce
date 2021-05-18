const caminho = require("path");
const dotenv = require("dotenv");
const { normalizarEmail } = require("../validacoes/autenticacao");
const configurarSocial = require("./autenticacao-social");

dotenv.config({ path: caminho.resolve(__dirname, "../../.env") });

const ENDERECOS_LOCAIS = ["localhost", "127.0.0.1", "[::1]"];

function inteiro(valor, padrao, nome, minimo, maximo) {
  const numero = Number(valor || padrao);
  if (!Number.isSafeInteger(numero) || numero < minimo || numero > maximo) {
    throw new Error("Configuração numérica inválida em " + nome + ".");
  }
  return numero;
}

function origem(valor, nome) {
  let url;
  try {
    url = new URL(valor);
  } catch {
    throw new Error("Informe uma origem HTTP ou HTTPS válida em " + nome + ".");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (url.protocol === "http:" && !ENDERECOS_LOCAIS.includes(url.hostname))
  ) {
    throw new Error(
      "Use uma origem HTTPS em " + nome + " ou HTTP no próprio computador.",
    );
  }
  return url.origin;
}

function opcional(valor, minimo, maximo) {
  const numero = /^\d+$/.test(valor || "") ? Number(valor) : NaN;
  return Number.isSafeInteger(numero) && numero >= minimo && numero <= maximo
    ? numero
    : null;
}

function configurarPagamento(fonte, nome, urlFrontend, urlBackend) {
  const ambiente = fonte.MERCADO_PAGO_AMBIENTE || (nome === "teste" ? "teste" : "sandbox");
  const comercial = ["homologacao", "producao"].includes(ambiente);
  const protocolo = fonte.MERCADO_PAGO_PROTOCOLO || (comercial ? "webhook" : "ipn");
  const segredoWebhook = fonte.MERCADO_PAGO_SEGREDO_WEBHOOK || "";
  const conta = fonte.MERCADO_PAGO_IDENTIFICADOR_CONTA || "";
  const token = fonte.MERCADO_PAGO_ACCESS_TOKEN || "";
  const notificacao = fonte.MERCADO_PAGO_URL_NOTIFICACAO || "";
  const destinoEsperado =
    urlBackend + "/api/v1/pagamentos/notificacoes/mercado-pago";
  const notificacaoValida =
    !notificacao ||
    (notificacao === destinoEsperado && notificacao.startsWith("https://"));
  const origensComerciais = [urlFrontend, urlBackend].every((origem) => {
    const url = new URL(origem);
    return url.protocol === "https:" && !ENDERECOS_LOCAIS.includes(url.hostname);
  });
  const configuracaoValida =
    /^[1-9]\d{0,29}$/.test(conta) &&
    ["ipn", "webhook"].includes(protocolo) &&
    (protocolo !== "webhook" || segredoWebhook.length >= 32) &&
    notificacaoValida &&
    ((nome === "teste" && ambiente === "teste" && !token) ||
      (nome === "desenvolvimento" && (
        (ambiente === "sandbox" && /^TEST-[A-Za-z0-9_-]+$/.test(token)) ||
        (comercial && /^APP_USR-[A-Za-z0-9_-]+$/.test(token) &&
          protocolo === "webhook" && origensComerciais)
      )));
  const habilitado = fonte.PAGAMENTO_HABILITADO === "true";
  if (habilitado && !configuracaoValida)
    throw new Error("Confira o ambiente, as credenciais e as URLs do Mercado Pago.");
  return {
    habilitado,
    ambiente,
    comercial,
    protocolo,
    segredoWebhook,
    conta,
    token,
    notificacao,
    parcelas: opcional(fonte.MERCADO_PAGO_MAXIMO_PARCELAS, 1, 36) || 1,
    pix: fonte.MERCADO_PAGO_PIX === "true",
    timeout: opcional(fonte.MERCADO_PAGO_TIMEOUT, 1, 15000) || 5000,
    responsaveisEstorno: (fonte.PAGAMENTO_RESPONSAVEIS_ESTORNO || "")
      .split(",")
      .map((id) => id.trim())
      .filter((id) => /^[1-9]\d{0,18}$/.test(id)),
  };
}

function configurarCorreios(fonte, nome) {
  const modo = fonte.CORREIOS_MODO || "indisponivel";
  if (modo === "indisponivel") return { modo };
  const ambiente = fonte.CORREIOS_AMBIENTE || "homologacao";
  const origens = {
    homologacao: "https://apihom.correios.com.br",
    producao: "https://api.correios.com.br",
  };
  let destino;
  if (modo === "api" && Object.prototype.hasOwnProperty.call(origens, ambiente))
    destino = origens[ambiente];
  if (
    modo === "controlado" &&
    nome === "teste" &&
    /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(fonte.CORREIOS_ORIGEM_TESTE || "")
  ) {
    destino = origem(fonte.CORREIOS_ORIGEM_TESTE, "CORREIOS_ORIGEM_TESTE");
  }
  if (!destino)
    throw new Error(
      "Confira CORREIOS_MODO, CORREIOS_AMBIENTE e a origem local de teste dos Correios.",
    );

  const usuario = fonte.CORREIOS_USUARIO || "";
  const acesso = fonte.CORREIOS_CODIGO_ACESSO || "";
  const cartao = fonte.CORREIOS_CARTAO_POSTAGEM || "";
  const contrato = fonte.CORREIOS_CONTRATO || "";
  const dr = fonte.CORREIOS_DR || "";
  const pac = fonte.CORREIOS_CODIGO_PAC || "";
  const sedex = fonte.CORREIOS_CODIGO_SEDEX || "";
  if (
    !/^[!-~]{1,128}$/.test(usuario) ||
    usuario.includes(":") ||
    !/^[!-~]{1,256}$/.test(acesso) ||
    !/^\d{1,20}$/.test(cartao) ||
    !/^\d{5}$/.test(pac) ||
    !/^\d{5}$/.test(sedex) ||
    pac === sedex
  ) {
    throw new Error(
      "Configure as credenciais, o cartão e os códigos distintos de PAC e SEDEX em CORREIOS_*.",
    );
  }
  if (
    (contrato && !/^\d{1,20}$/.test(contrato)) ||
    (dr && !/^\d{1,2}$/.test(dr))
  ) {
    throw new Error("Confira CORREIOS_CONTRATO e CORREIOS_DR.");
  }
  return {
    modo,
    origem: destino,
    usuario,
    acesso,
    cartao,
    contrato,
    dr: dr === "" ? null : Number(dr),
    modalidades: { pac, sedex },
    timeout: inteiro(fonte.CORREIOS_TIMEOUT, 3500, "CORREIOS_TIMEOUT", 1, 15000),
  };
}

function configurarEmails(fonte, nome, urlFrontend) {
  const modo = fonte.EMAIL_MODO || (nome === "demonstracao" ? "demonstracao" : "desabilitado");
  const modos = nome === "demonstracao" ? ["demonstracao", "desabilitado"]
    : nome === "teste" ? ["desabilitado"] : ["desabilitado", "sendgrid"];
  if (!modos.includes(modo)) throw new Error("Confira EMAIL_MODO para o ambiente selecionado.");
  if (modo !== "sendgrid") return { modo };

  const ambiente = fonte.EMAIL_AMBIENTE;
  if (!["homologacao", "producao"].includes(ambiente)) {
    throw new Error("Defina EMAIL_AMBIENTE como homologacao ou producao para SendGrid.");
  }

  const remetente = normalizarEmail(fonte.EMAIL_REMETENTE);
  const responderPara = normalizarEmail(fonte.EMAIL_RESPONDER_PARA || remetente);
  const listaTeste = (fonte.EMAIL_DESTINATARIOS_TESTE || "").trim();
  const destinatariosTeste = listaTeste ? listaTeste.split(",").map(normalizarEmail) : [];
  if (ambiente === "homologacao" && (!destinatariosTeste.length || destinatariosTeste.includes(""))) {
    throw new Error("Informe endereços válidos em EMAIL_DESTINATARIOS_TESTE para homologação.");
  }
  if (ambiente === "producao" && listaTeste) {
    throw new Error("Use EMAIL_DESTINATARIOS_TESTE somente em homologação.");
  }
  const chaveApi = fonte.EMAIL_API_CHAVE || "";
  const chaveFila = fonte.EMAIL_FILA_CHAVE || "";
  if (!remetente || !/^SG\.[a-zA-Z0-9._-]{1,252}$/.test(chaveApi)) {
    throw new Error("Configure EMAIL_API_CHAVE e EMAIL_REMETENTE válidos para SendGrid.");
  }
  if (!responderPara) throw new Error("Confira EMAIL_RESPONDER_PARA.");
  if (!/^[a-f0-9]{64}$/i.test(chaveFila)) throw new Error("Configure EMAIL_FILA_CHAVE com 32 bytes aleatórios em hexadecimal.");
  if (!urlFrontend.startsWith("https:")) throw new Error("Use HTTPS em URL_FRONTEND com o SendGrid habilitado.");
  return {
    modo, ambiente, remetente, responderPara, destinatariosTeste, chaveApi, chaveFila,
    timeout: inteiro(fonte.EMAIL_TIMEOUT, 5000, "EMAIL_TIMEOUT", 1, 15000),
    intervaloMs: inteiro(fonte.EMAIL_INTERVALO_SEGUNDOS, 5, "EMAIL_INTERVALO_SEGUNDOS", 1, 300) * 1000,
  };
}

function lerAmbiente(fonte = process.env) {
  const nome = fonte.AMBIENTE || "desenvolvimento";
  if (!["desenvolvimento", "teste", "demonstracao"].includes(nome)) {
    throw new Error(
      "AMBIENTE deve ser desenvolvimento, teste ou demonstracao.",
    );
  }
  const porta = inteiro(fonte.PORTA, 3000, "PORTA", 1, 65535);
  const urlFrontend = origem(
    fonte.URL_FRONTEND || "http://localhost:8080",
    "URL_FRONTEND",
  );
  const urlBackend = origem(
    fonte.URL_BACKEND || "http://localhost:" + porta,
    "URL_BACKEND",
  );
  const cookieSeguro = urlBackend.startsWith("https:");
  const segredo = fonte.SESSAO_SEGREDO;
  if (typeof segredo !== "string" || Buffer.byteLength(segredo.trim()) < 32) {
    throw new Error(
      "Configure SESSAO_SEGREDO com pelo menos 32 bytes aleatórios.",
    );
  }
  if (fonte.PROXY_LOCAL && !["true", "false"].includes(fonte.PROXY_LOCAL)) {
    throw new Error("PROXY_LOCAL deve ser true ou false.");
  }
  return {
    nome,
    porta,
    urlFrontend,
    urlBackend,
    cookieSeguro,
    segredo,
    duracaoSessao: inteiro(
      fonte.SESSAO_DURACAO,
      28800000,
      "SESSAO_DURACAO",
      60000,
      604800000,
    ),
    host: fonte.HOST || "127.0.0.1",
    diretorioImagens:
      fonte.DIRETORIO_IMAGENS &&
      caminho.resolve(__dirname, "../../..", fonte.DIRETORIO_IMAGENS),
    proxyLocal: fonte.PROXY_LOCAL === "true",
    social: configurarSocial(fonte, urlFrontend, urlBackend),
    posVenda: {
      diasTrocaComercial: inteiro(fonte.POS_VENDA_TROCA_COMERCIAL_DIAS, 0,
        "POS_VENDA_TROCA_COMERCIAL_DIAS", 0, 365),
    },
    reservaMs:
      inteiro(
        fonte.PEDIDO_RESERVA_SEGUNDOS,
        1800,
        "PEDIDO_RESERVA_SEGUNDOS",
        1,
        604800,
      ) * 1000,
    pagamento: configurarPagamento(fonte, nome, urlFrontend, urlBackend),
    emails: configurarEmails(fonte, nome, urlFrontend),
    rotinasFinanceiras: {
      expiracaoMs:
        inteiro(
          fonte.PEDIDO_EXPIRACAO_INTERVALO_SEGUNDOS,
          60,
          "PEDIDO_EXPIRACAO_INTERVALO_SEGUNDOS",
          0,
          86400,
        ) * 1000,
      reconciliacaoMs:
        inteiro(
          fonte.PAGAMENTO_CONCILIACAO_INTERVALO_SEGUNDOS,
          300,
          "PAGAMENTO_CONCILIACAO_INTERVALO_SEGUNDOS",
          0,
          86400,
        ) * 1000,
    },
    frete: {
      correios: configurarCorreios(fonte, nome),
      cepOrigem: fonte.CORREIOS_CEP_ORIGEM,
      timeout: opcional(fonte.CORREIOS_TIMEOUT, 1, 15000) || 3500,
      validadeMs:
        inteiro(fonte.FRETE_VALIDADE_COTACAO, 900, "FRETE_VALIDADE_COTACAO", 1, 3600) *
        1000,
      embalagemGr: opcional(fonte.FRETE_EMBALAGEM_PESO_GR, 1, 30000),
      espessuraMm: opcional(fonte.FRETE_EMBALAGEM_ESPESSURA_MM, 1, 500),
    },
  };
}

module.exports = { inteiro, lerAmbiente };
