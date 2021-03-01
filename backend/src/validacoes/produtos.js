const ErroAplicacao = require("../utilitarios/erros");

const TAMANHOS = ["P", "M", "G", "GG", "3G", "4G"];
const LIMITE_QUANTIDADE = 999999;
const LIMITE_INTEIRO = 2147483647;
const LIMITE_VARIACOES = 100;
const CATEGORIA = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKU = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;

function invalidar(campo, mensagem) {
  throw new ErroAplicacao(422, "validacao", "Confira os dados informados.", {
    [campo]: mensagem,
  });
}

function objeto(valor, campo) {
  if (!valor || typeof valor !== "object" || Array.isArray(valor))
    invalidar(campo, "Informe um objeto válido.");
  return valor;
}

function texto(valor, campo, limite, opcional = false) {
  if (opcional && (valor == null || valor === "")) return null;
  if (
    typeof valor !== "string" ||
    !valor.trim() ||
    valor.length > limite ||
    valor.includes("\0")
  ) {
    invalidar(campo, "Informe um texto de até " + limite + " caracteres.");
  }
  return valor.trim();
}

function booleano(valor, campo, padrao) {
  if (valor === undefined) return padrao;
  if (typeof valor !== "boolean") invalidar(campo, "Informe um status válido.");
  return valor;
}

function preco(valor, campo, opcional = false) {
  if (opcional && valor == null) return null;
  const centavos = typeof valor === "number" ? Math.round(valor * 100) : NaN;
  if (
    !Number.isSafeInteger(centavos) ||
    centavos < 0 ||
    centavos > LIMITE_INTEIRO ||
    centavos / 100 !== valor
  ) {
    invalidar(
      campo,
      "Informe um preço entre R$ 0,00 e R$ 21.474.836,47, com até duas casas decimais.",
    );
  }
  return centavos;
}

function identificador(valor) {
  const id =
    typeof valor === "number" && Number.isSafeInteger(valor)
      ? String(valor)
      : valor;
  if (
    typeof id !== "string" ||
    !/^[1-9]\d{0,18}$/.test(id) ||
    BigInt(id) > 9223372036854775807n
  )
    return null;
  return id;
}

function sku(valor, campo) {
  const codigo = texto(valor, campo, 64).toUpperCase();
  if (codigo.length > 64 || !SKU.test(codigo))
    invalidar(campo, "Use letras, números, pontos, hífens ou sublinhados.");
  return codigo;
}

function quantidade(valor, campo) {
  if (!Number.isSafeInteger(valor) || valor < 0 || valor > LIMITE_QUANTIDADE) {
    invalidar(campo, "Informe uma quantidade inteira entre 0 e 999.999.");
  }
  return valor;
}

function chaveVariacao({ tamanho, cor }) {
  return JSON.stringify([
    tamanho,
    cor === null ? null : cor.toLocaleLowerCase("pt-BR"),
  ]);
}

function grade(dados, exigirTamanho = true) {
  const estoque = objeto(
    dados.estoque === undefined ? {} : dados.estoque,
    "estoque",
  );
  const variacoes = dados.variacoes === undefined ? [] : dados.variacoes;
  if (!Array.isArray(variacoes) || variacoes.length > LIMITE_VARIACOES)
    invalidar("variacoes", "Informe até 100 variações.");
  const simples = Object.entries(estoque).map(([tamanho, unidades]) => {
    if (!TAMANHOS.includes(tamanho))
      invalidar("estoque", "Selecione tamanhos válidos.");
    return {
      tamanho,
      cor: null,
      estoque: quantidade(unidades, "estoque-" + tamanho),
      ativo: true,
    };
  });
  if (simples.length && variacoes.length)
    invalidar("estoque", "Use estoque por tamanho ou por variação.");
  if (exigirTamanho && !simples.length && !variacoes.length)
    invalidar("estoque", "Selecione pelo menos um tamanho.");
  const chaves = new Set();
  const ids = new Set();
  const skus = new Set();
  const coloridas = variacoes.map((valor) => {
    const item = objeto(valor, "variacoes");
    if (!TAMANHOS.includes(item.tamanho))
      invalidar("variacoes", "Selecione tamanhos válidos.");
    const id = identificador(item.id);
    if (
      item.id != null &&
      !id &&
      (typeof item.id !== "string" ||
        !/^variacao-[a-z0-9-]{1,100}$/i.test(item.id))
    ) {
      invalidar("variacoes", "Identificador de variação inválido.");
    }
    const variacao = {
      id,
      tamanho: item.tamanho,
      cor: texto(item.cor, "variacoes", 80),
      sku:
        item.sku == null || item.sku === "" ? null : sku(item.sku, "variacoes"),
      estoque: quantidade(item.estoque, "variacoes"),
      ativo: booleano(item.ativo, "variacoes", true),
      precoCentavos: preco(item.preco, "variacoes", true),
      ...validarLogistica(item.logistica),
    };
    const chave = chaveVariacao(variacao);
    if (
      chaves.has(chave) ||
      (id && ids.has(id)) ||
      (variacao.sku && skus.has(variacao.sku))
    ) {
      invalidar(
        "variacoes",
        "Use uma combinação de cor, tamanho e SKU única para cada variação.",
      );
    }
    chaves.add(chave);
    if (id) ids.add(id);
    if (variacao.sku) skus.add(variacao.sku);
    return variacao;
  });
  return [...simples, ...coloridas];
}

const CAMPOS_LOGISTICA = {
  pesoGr: 1,
  comprimentoCm: 10,
  larguraCm: 10,
  alturaCm: 10,
};

function validarLogistica(valor) {
  if (valor === undefined) return {};
  const dados = valor === null ? {} : objeto(valor, "logistica");
  const medidas = Object.entries(CAMPOS_LOGISTICA).map(([campo, escala]) => {
    const medida = dados[campo];
    const inteiro =
      typeof medida === "number" ? Math.round(medida * escala) : NaN;
    if (
      medida != null &&
      (!Number.isSafeInteger(inteiro) ||
        inteiro / escala !== medida ||
        inteiro <= 0 ||
        inteiro > (escala === 1 ? 30000 : 1050))
    ) {
      invalidar(
        "logistica",
        "Informe o peso em gramas (até 30.000) e as dimensões em cm (até 105, com uma casa decimal).",
      );
    }
    return medida == null ? null : inteiro;
  });
  const [pesoGr, comprimentoMm, larguraMm, alturaMm] = medidas;
  if (
    medidas.some((medida) => medida === null) &&
    medidas.some((medida) => medida !== null)
  ) {
    invalidar(
      "logistica",
      "Preencha o peso e as três dimensões ou deixe todos os campos vazios.",
    );
  }
  return { pesoGr, comprimentoMm, larguraMm, alturaMm };
}

function serializarLogistica(item) {
  return item.pesoGr == null
    ? null
    : {
        pesoGr: item.pesoGr,
        comprimentoCm: item.comprimentoMm / 10,
        larguraCm: item.larguraMm / 10,
        alturaCm: item.alturaMm / 10,
      };
}

function validarProduto(corpo) {
  const dados = objeto(corpo, "formulario");
  const categoriaId = texto(dados.categoria, "categoria", 64);
  if (!CATEGORIA.test(categoriaId))
    invalidar("categoria", "Selecione uma categoria válida.");
  const precoCentavos = preco(dados.preco, "preco");
  const precoOriginalCentavos = preco(
    dados.precoOriginal,
    "precoOriginal",
    true,
  );
  if (precoOriginalCentavos != null && precoOriginalCentavos <= precoCentavos) {
    invalidar(
      "precoOriginal",
      "Informe um preço original maior que o preço atual.",
    );
  }
  const caracteristicas =
    dados.caracteristicas === undefined ? [] : dados.caracteristicas;
  if (!Array.isArray(caracteristicas) || caracteristicas.length > 50)
    invalidar("caracteristicas", "Informe até 50 características.");
  return {
    categoriaId,
    precoCentavos,
    precoOriginalCentavos,
    ...validarLogistica(dados.logistica),
    nome: texto(dados.nome, "nome", 160),
    sku: sku(dados.sku, "sku"),
    cor: texto(dados.cor, "cor", 80, true),
    descricao: texto(dados.descricao, "descricao", 2000),
    caracteristicas: caracteristicas.map((item) =>
      texto(item, "caracteristicas", 300),
    ),
    destaque: booleano(dados.destaque, "destaque"),
    ativo: booleano(dados.ativo, "ativo"),
    publicado: booleano(dados.publicado, "publicado"),
  };
}

function parametroInvalido(campo) {
  throw new ErroAplicacao(400, "parametro-invalido", "Parâmetro inválido.", {
    [campo]: "Confira este filtro.",
  });
}

function parametro(consulta, campo, limite, aceitos) {
  const valor = consulta[campo];
  if (valor === undefined) return undefined;
  if (
    typeof valor !== "string" ||
    valor.length > limite ||
    valor.includes("\0") ||
    (aceitos && !aceitos.includes(valor))
  )
    parametroInvalido(campo);
  return valor.trim();
}

function paginacao(consulta, tamanhoPadrao) {
  const pagina = parametro(consulta, "pagina", 10);
  const porPagina = parametro(consulta, "porPagina", 2);
  if (
    pagina !== undefined &&
    (!/^[1-9]\d*$/.test(pagina) || Number(pagina) > LIMITE_INTEIRO)
  )
    parametroInvalido("pagina");
  if (
    porPagina !== undefined &&
    (!/^[1-9]\d*$/.test(porPagina) || Number(porPagina) > 50)
  )
    parametroInvalido("porPagina");
  return {
    pagina: Number(pagina || 1),
    porPagina: Number(porPagina || tamanhoPadrao),
  };
}

function filtros(consulta, administrativo) {
  const categoria = parametro(consulta, "categoria", 64);
  if (categoria && !CATEGORIA.test(categoria)) parametroInvalido("categoria");
  const comuns = {
    ...paginacao(consulta, administrativo ? 20 : 12),
    categoria,
    busca: parametro(consulta, "busca", 160),
  };
  if (administrativo)
    return {
      ...comuns,
      disponibilidade: parametro(consulta, "disponibilidade", 10, [
        "disponivel",
        "baixo",
        "esgotado",
      ]),
      situacao: parametro(consulta, "situacao", 7, ["ativo", "inativo"]),
    };
  return {
    ...comuns,
    cor: parametro(consulta, "cor", 80),
    tamanho: parametro(consulta, "tamanho", 2, TAMANHOS),
    disponivel: parametro(consulta, "disponivel", 5, ["true", "false"]),
    destaque: parametro(consulta, "destaque", 5, ["true", "false"]),
    ordem: parametro(consulta, "ordem", 12, [
      "padrao",
      "crescente",
      "decrescente",
    ]),
  };
}

module.exports = {
  TAMANHOS,
  CATEGORIA,
  LIMITE_QUANTIDADE,
  LIMITE_INTEIRO,
  invalidar,
  objeto,
  texto,
  booleano,
  identificador,
  chaveVariacao,
  quantidade,
  grade,
  validarProduto,
  serializarLogistica,
  paginacao,
  filtros,
};
