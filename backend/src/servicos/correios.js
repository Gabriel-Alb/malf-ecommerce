const ErroAplicacao = require("../utilitarios/erros");
const { validarRastreamento } = require("../validacoes/fretes");
const {
  indisponivel,
  centavos,
  semCobertura,
  semRastreamento,
} = require("./contrato-correios");

const MODALIDADES = { "04510": "pac", "04014": "sedex" };
const LIMITE_RESPOSTA = 64 * 1024;
const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const RESTRICOES = new Set([
  "-3",
  "-4",
  "-6",
  "-10",
  "006",
  "007",
  "008",
  "009",
  "010",
  "011",
]);

function lerXml(corpo, raizEsperada) {
  if (typeof corpo !== "string" && !Buffer.isBuffer(corpo))
    throw indisponivel("correios-resposta-invalida");
  if (Buffer.byteLength(corpo) > LIMITE_RESPOSTA)
    throw indisponivel("correios-resposta-invalida");
  const latino =
    Buffer.isBuffer(corpo) &&
    /encoding\s*=\s*["']iso-8859-1["']/i.test(corpo.toString("ascii", 0, 100));
  const xml = (
    Buffer.isBuffer(corpo) ? corpo.toString(latino ? "latin1" : "utf8") : corpo
  )
    .trim()
    .replace(/^<\?xml [^<>?]*\?>\s*/, "");
  // Apenas elementos e texto do contrato. Declarações, inclusões e entidades externas são recusadas.
  const tokens = /<\/?([A-Za-z][\w-]*)(\/?)>|([^<]+)/gy;
  const documento = { filhos: [], texto: "" };
  const pilha = [documento];
  let posicao = 0;
  let token;
  while ((token = tokens.exec(xml))) {
    posicao = tokens.lastIndex;
    const no = pilha[pilha.length - 1];
    if (token[3] !== undefined) {
      if (
        /&(?!amp;|lt;|gt;|quot;|apos;)/.test(token[3]) ||
        [...token[3]].some(
          (caractere) =>
            caractere === "\ufffd" ||
            (caractere.charCodeAt(0) < 32 && !"\t\n\r".includes(caractere)),
        )
      )
        break;
      no.texto += token[3].replace(
        /&(amp|lt|gt|quot|apos);/g,
        (_, chave) => ENTIDADES[chave],
      );
    } else if (token[0][1] === "/") {
      if (
        token[2] ||
        token[1] !== no.nome ||
        (no.filhos.length && no.texto.trim())
      )
        break;
      pilha.pop();
    } else {
      if (pilha.length >= 12) break;
      const filho = { nome: token[1], texto: "", filhos: [] };
      no.filhos.push(filho);
      if (!token[2]) pilha.push(filho);
    }
  }
  const [raiz] = documento.filhos;
  if (
    token ||
    posicao !== xml.length ||
    pilha.length !== 1 ||
    documento.texto.trim() ||
    documento.filhos.length !== 1 ||
    raiz.nome !== raizEsperada
  )
    throw indisponivel("correios-resposta-invalida");
  return raiz;
}

function filhos(no, nome) {
  return no.filhos.filter((filho) => filho.nome === nome);
}

function campo(no, nome) {
  const encontrados = filhos(no, nome);
  if (encontrados.length > 1 || encontrados[0]?.filhos.length)
    throw indisponivel("correios-resposta-invalida");
  return (encontrados[0]?.texto || "").trim();
}

function interpretarCotacao(corpo) {
  const resposta = lerXml(corpo, "Servicos");
  const linhas = filhos(resposta, "cServico");
  const codigos = new Set();
  if (!linhas.length || linhas.length !== resposta.filhos.length)
    throw indisponivel("correios-resposta-invalida");
  const opcoes = linhas.flatMap((linha) => {
    const servico = campo(linha, "Codigo");
    const codigo = /^\d{5}$/.test(servico) && MODALIDADES[servico];
    const erro = campo(linha, "Erro");
    if (!codigo || codigos.has(codigo) || !/^-?\d{1,4}$/.test(erro))
      throw indisponivel("correios-resposta-invalida");
    codigos.add(codigo);
    if (RESTRICOES.has(erro)) return [];
    if (erro !== "0") throw indisponivel();
    const domicilio = campo(linha, "EntregaDomiciliar");
    if (domicilio === "N") return [];
    const prazo = campo(linha, "PrazoEntrega");
    if (!/^[1-9]\d{0,2}$/.test(prazo) || domicilio !== "S")
      throw indisponivel("correios-resposta-invalida");
    return [
      {
        codigo,
        nome: codigo.toUpperCase(),
        precoCentavos: centavos(campo(linha, "Valor")),
        dias: Number(prazo),
      },
    ];
  });
  if (!opcoes.length) throw semCobertura();
  return opcoes;
}

function parametrosCalcPrecoPrazo({ cepOrigem, cepDestino, pacote }) {
  return {
    nCdEmpresa: "",
    sDsSenha: "",
    nCdServico: Object.keys(MODALIDADES).join(","),
    sCepOrigem: cepOrigem,
    sCepDestino: cepDestino,
    nVlPeso: (pacote.pesoGr / 1000).toFixed(3).replace(".", ","),
    nCdFormato: "1",
    nVlComprimento: String(pacote.comprimentoCm),
    nVlAltura: String(pacote.alturaCm),
    nVlLargura: String(pacote.larguraCm),
    nVlDiametro: "0",
    sCdMaoPropria: "N",
    nVlValorDeclarado: "0",
    sCdAvisoRecebimento: "N",
    StrRetorno: "xml",
  };
}

function dataEvento(data, hora) {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(data);
  if (!partes || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(hora))
    throw indisponivel("correios-resposta-invalida");
  const [, dia, mes, ano] = partes;
  const iso = ano + "-" + mes + "-" + dia;
  const dataValidada = new Date(iso + "T00:00:00Z");
  if (
    !Number.isFinite(dataValidada.getTime()) ||
    dataValidada.toISOString().slice(0, 10) !== iso
  ) {
    throw indisponivel("correios-resposta-invalida");
  }
  return iso + "T" + (hora.length === 5 ? hora + ":00" : hora);
}

function interpretarRastreamento(corpo, codigo) {
  const objetos = filhos(lerXml(corpo, "sroxml"), "objeto");
  if (objetos.length !== 1 || campo(objetos[0], "numero") !== codigo)
    throw indisponivel("correios-resposta-invalida");
  const [objeto] = objetos;
  const erro = campo(objeto, "erro");
  if (erro) {
    if (/não (?:encontrad|localizad|consta)|inexistente/i.test(erro)) {
      throw semRastreamento();
    }
    throw indisponivel();
  }
  const eventos = filhos(objeto, "evento")
    .map((evento) => {
      const descricao = campo(evento, "descricao");
      const tipo = campo(evento, "tipo");
      const status = campo(evento, "status");
      if (
        !descricao ||
        descricao.length > 500 ||
        !/^[A-Z]{2,4}$/.test(tipo) ||
        !/^\d{1,3}$/.test(status)
      ) {
        throw indisponivel("correios-resposta-invalida");
      }
      const localizacao = ["local", "cidade", "uf"]
        .map((nome) => campo(evento, nome))
        .filter(Boolean);
      if (localizacao.some((parte) => parte.length > 120))
        throw indisponivel("correios-resposta-invalida");
      return {
        ocorridoEm: dataEvento(campo(evento, "data"), campo(evento, "hora")),
        descricao,
        tipo,
        status,
        ...(localizacao.length ? { localizacao: localizacao.join(" · ") } : {}),
      };
    })
    .sort((a, b) => b.ocorridoEm.localeCompare(a.ocorridoEm));
  if (!eventos.length) throw semRastreamento();
  return { codigo, situacao: eventos[0].descricao, eventos };
}

function criarServicoCorreios({ timeout = 3500, transporte = {} } = {}) {
  async function consultar(operacao, dados) {
    if (!transporte[operacao]) throw indisponivel();
    const controle = {};
    let limite;
    try {
      const espera = new Promise((_, rejeitar) => {
        limite = setTimeout(() => {
          rejeitar(indisponivel("correios-timeout"));
          if (controle.aoCancelar) controle.aoCancelar();
        }, timeout);
      });
      return await Promise.race([
        espera,
        transporte[operacao](dados, controle),
      ]);
    } catch (erro) {
      if (erro instanceof ErroAplicacao && erro.codigo === "correios-timeout")
        throw erro;
      throw indisponivel();
    } finally {
      clearTimeout(limite);
    }
  }

  return {
    async cotar(dados) {
      return interpretarCotacao(
        await consultar("cotar", parametrosCalcPrecoPrazo(dados)),
      );
    },
    async rastrear(valor) {
      const codigo = validarRastreamento(valor);
      return interpretarRastreamento(
        await consultar("rastrear", {
          Tipo: "L",
          Resultado: "T",
          Objetos: codigo,
        }),
        codigo,
      );
    },
  };
}

module.exports = criarServicoCorreios;
