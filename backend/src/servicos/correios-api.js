const http = require("http");
const https = require("https");
const { validarRastreamento } = require("../validacoes/fretes");
const {
  indisponivel,
  centavos,
  semCobertura,
  semRastreamento,
} = require("./contrato-correios");

const LIMITE_RESPOSTA = 128 * 1024;
const restricoes = /^(?:ERP-006|PRZ-008):/;
const respostaInvalida = () => indisponivel("correios-resposta-invalida");
const timeout = () => indisponivel("correios-timeout");

function requisitarJson(url, { autorizacao, corpo, ate, rastreamento }) {
  return new Promise((resolver, rejeitar) => {
    const restante = ate - Date.now();
    if (restante <= 0) return rejeitar(timeout());
    const dados = corpo && JSON.stringify(corpo);
    const headers = { Accept: "application/json", Authorization: autorizacao };
    if (dados)
      Object.assign(headers, {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(dados),
      });

    const cliente = url.protocol === "https:" ? https : http;
    const requisicao = cliente.request(
      url,
      { method: dados ? "POST" : "GET", headers, agent: false },
      (resposta) => {
        function falhar(erro) {
          rejeitar(erro);
          requisicao.destroy();
        }
        if ([401, 403].includes(resposta.statusCode))
          return falhar(indisponivel("correios-autenticacao"));
        if (rastreamento && resposta.statusCode === 404)
          return falhar(semRastreamento());
        if (![200, 201, 206].includes(resposta.statusCode))
          return falhar(indisponivel());
        if (
          !/^application\/json\b/i.test(
            resposta.headers["content-type"] || "",
          ) ||
          Number(resposta.headers["content-length"]) > LIMITE_RESPOSTA
        )
          return falhar(respostaInvalida());
        let tamanho = 0;
        const partes = [];
        resposta.on("data", (parte) => {
          tamanho += parte.length;
          if (tamanho > LIMITE_RESPOSTA) falhar(respostaInvalida());
          else partes.push(parte);
        });
        resposta.on("aborted", () => rejeitar(indisponivel()));
        resposta.on("error", () => rejeitar(indisponivel()));
        resposta.on("end", () => {
          try {
            resolver(JSON.parse(Buffer.concat(partes).toString("utf8")));
          } catch {
            rejeitar(respostaInvalida());
          }
        });
      },
    );
    const limite = setTimeout(() => {
      rejeitar(timeout());
      requisicao.destroy();
    }, restante);
    requisicao.once("error", () => rejeitar(indisponivel()));
    requisicao.once("close", () => clearTimeout(limite));
    requisicao.end(dados);
  });
}

function indexar(resposta, solicitados) {
  if (!Array.isArray(resposta) || resposta.length !== solicitados.length)
    throw respostaInvalida();
  const porCodigo = new Map();
  for (const linha of resposta) {
    const pedido = solicitados.find(
      ({ coProduto }) => coProduto === linha?.coProduto,
    );
    if (
      !pedido ||
      porCodigo.has(linha.coProduto) ||
      linha.nuRequisicao !== pedido.nuRequisicao
    )
      throw respostaInvalida();
    if (linha.txErro != null && linha.txErro !== "") {
      if (typeof linha.txErro !== "string" || !restricoes.test(linha.txErro))
        throw indisponivel();
      porCodigo.set(linha.coProduto, null);
    } else {
      porCodigo.set(linha.coProduto, linha);
    }
  }
  return porCodigo;
}

function interpretarOpcoes(precos, prazos, modalidades) {
  const opcoes = [];
  for (const [codigo, coProduto] of modalidades) {
    const preco = precos.get(coProduto);
    const prazo = prazos.get(coProduto);
    const precoCentavos = preco && centavos(preco.pcFinal);
    if (preco && precoCentavos <= 0) throw respostaInvalida();
    if (
      prazo &&
      (!["S", "N"].includes(prazo.entregaDomiciliar) ||
        !Number.isSafeInteger(prazo.prazoEntrega) ||
        prazo.prazoEntrega < 0 ||
        prazo.prazoEntrega > 999)
    )
      throw respostaInvalida();
    if (preco && prazo?.entregaDomiciliar === "S") {
      opcoes.push({
        codigo,
        nome: codigo.toUpperCase(),
        precoCentavos,
        dias: prazo.prazoEntrega,
      });
    }
  }
  if (!opcoes.length) throw semCobertura();
  return opcoes;
}

function dataValida(valor) {
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?$/.test(
      valor,
    )
  )
    return false;
  const local = valor.slice(0, 19);
  const utc = new Date(local + "Z");
  return (
    Number.isFinite(Date.parse(valor)) &&
    Number.isFinite(utc.getTime()) &&
    utc.toISOString().slice(0, 19) === local
  );
}

function textoValido(valor, limite) {
  return (
    typeof valor === "string" &&
    !!valor.trim() &&
    valor.length <= limite &&
    [...valor].every(
      (caractere) =>
        caractere.charCodeAt(0) >= 32 &&
        !["\x7f", "\ufffd"].includes(caractere),
    )
  );
}

function interpretarRastro(resposta, codigo) {
  const objetos = resposta?.objetos;
  if (
    !Array.isArray(objetos) ||
    objetos.length !== 1 ||
    objetos[0]?.codObjeto !== codigo
  )
    throw respostaInvalida();
  const objeto = objetos[0];
  if (objeto.mensagem) {
    if (
      typeof objeto.mensagem === "string" &&
      /não (?:encontrad|localizad|consta)|inexistente/i.test(objeto.mensagem)
    ) {
      throw semRastreamento();
    }
    throw indisponivel();
  }
  if (!Array.isArray(objeto.eventos)) throw respostaInvalida();
  if (!objeto.eventos.length) throw semRastreamento();
  const eventos = objeto.eventos
    .map((evento) => {
      const {
        codigo: tipo,
        tipo: status,
        dtHrCriado: ocorridoEm,
        descricao,
        unidade,
      } = evento || {};
      if (
        !textoValido(descricao, 500) ||
        !textoValido(tipo, 4) ||
        !/^[A-Z]{2,4}$/.test(tipo) ||
        typeof status !== "string" ||
        !/^\d{1,3}$/.test(status) ||
        !dataValida(ocorridoEm)
      )
        throw respostaInvalida();
      const partes = [
        unidade?.tipo,
        unidade?.endereco?.cidade,
        unidade?.endereco?.uf,
      ].filter((parte) => parte != null && parte !== "");
      if (!partes.every((parte) => textoValido(parte, 120)))
        throw respostaInvalida();
      return {
        ocorridoEm,
        descricao,
        tipo,
        status,
        ...(partes.length ? { localizacao: partes.join(" · ") } : {}),
      };
    })
    .sort((a, b) => Date.parse(b.ocorridoEm) - Date.parse(a.ocorridoEm));
  return { codigo, situacao: eventos[0].descricao, eventos };
}

function criarCorreiosApi(configuracao, requisitar = requisitarJson) {
  const {
    origem,
    usuario,
    acesso,
    cartao,
    modalidades,
    timeout: tempo,
  } = configuracao;
  const basic =
    "Basic " + Buffer.from(usuario + ":" + acesso).toString("base64");
  const servicos = Object.entries(modalidades);
  let credencial;
  let autenticando;

  function autenticar(ate) {
    if (credencial?.expiraEm > Date.now() + 30000) return credencial;
    if (!autenticando) {
      autenticando = requisitar(
        new URL("/token/v1/autentica/cartaopostagem", origem),
        {
          autorizacao: basic,
          corpo: { numero: cartao },
          ate,
        },
      )
        .then((dados) => {
          const { token, expiraEm: validade } = dados || {};
          if (
            typeof token !== "string" ||
            !/^[A-Za-z0-9._~+/=-]{1,8192}$/.test(token) ||
            !dataValida(validade)
          )
            throw respostaInvalida();
          const expiraEm = Date.parse(
            validade.length === 19 || /\.\d+$/.test(validade)
              ? validade + "-03:00"
              : validade,
          );
          if (expiraEm <= Date.now())
            throw indisponivel("correios-autenticacao");
          credencial = { autorizacao: "Bearer " + token, expiraEm };
          return credencial;
        })
        .finally(() => {
          autenticando = null;
        });
    }
    return autenticando;
  }

  async function enviar(caminho, autenticacao, opcoes) {
    try {
      return await requisitar(new URL(caminho, origem), {
        ...opcoes,
        autorizacao: autenticacao.autorizacao,
      });
    } catch (erro) {
      if (
        erro.codigo === "correios-autenticacao" &&
        credencial === autenticacao
      )
        credencial = null;
      throw erro;
    }
  }

  return {
    async cotar({ cepOrigem, cepDestino, pacote }) {
      const ate = Date.now() + tempo;
      const autenticacao = await autenticar(ate);
      const parametrosPrazo = servicos.map(([, coProduto], i) => ({
        coProduto,
        nuRequisicao: String(i + 1),
        cepOrigem,
        cepDestino,
      }));
      const parametrosProduto = parametrosPrazo.map((parametro) => ({
        ...parametro,
        psObjeto: String(pacote.pesoGr),
        tpObjeto: "2",
        comprimento: String(pacote.comprimentoCm),
        largura: String(pacote.larguraCm),
        altura: String(pacote.alturaCm),
      }));
      const [precos, prazos] = await Promise.all([
        enviar("/preco/v1/nacional", autenticacao, {
          ate,
          corpo: { idLote: "1", parametrosProduto },
        }),
        enviar("/prazo/v1/nacional", autenticacao, {
          ate,
          corpo: { idLote: "1", parametrosPrazo },
        }),
      ]);
      return interpretarOpcoes(
        indexar(precos, parametrosProduto),
        indexar(prazos, parametrosPrazo),
        servicos,
      );
    },
    async rastrear(valor) {
      const codigo = validarRastreamento(valor);
      const ate = Date.now() + tempo;
      const autenticacao = await autenticar(ate);
      const resposta = await enviar(
        "/srorastro/v1/objetos/" + codigo + "?resultado=T",
        autenticacao,
        { ate, rastreamento: true },
      );
      return interpretarRastro(resposta, codigo);
    },
  };
}

module.exports = criarCorreiosApi;
