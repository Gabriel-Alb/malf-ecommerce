// O localStorage mantém o formato v1 para compartilhar dados com abas de versões anteriores.
function converterRegistro(registro, campos, paraPortugues) {
  if (!registro || typeof registro !== "object" || Array.isArray(registro))
    return registro;

  const conversoes = new Map(
    campos.map(([chaveV1, chavePt, converter]) =>
      paraPortugues
        ? [chaveV1, [chavePt, converter]]
        : [chavePt, [chaveV1, converter]],
    ),
  );
  return Object.fromEntries(
    Object.entries(registro).map(([chave, valor]) => {
      const conversao = conversoes.get(chave);
      if (!conversao) return [chave, valor];
      const [chaveConvertida, converter] = conversao;
      return [
        chaveConvertida,
        converter ? converter(valor, paraPortugues) : valor,
      ];
    }),
  );
}

function converterLista(lista, campos, paraPortugues) {
  return Array.isArray(lista)
    ? lista.map((registro) =>
        converterRegistro(registro, campos, paraPortugues),
      )
    : lista;
}

function converterCodigo(codigo, pares, paraPortugues) {
  const par = pares.find(
    ([codigoV1, codigoPt]) => (paraPortugues ? codigoV1 : codigoPt) === codigo,
  );
  return par ? par[paraPortugues ? 1 : 0] : codigo;
}

const CAMPOS_PRODUTO = [
  ["name", "nome"],
  ["color", "cor"],
  ["category", "categoria"],
  ["price", "preco"],
  ["image", "imagem"],
  ["imageAlt", "textoAlternativoImagem"],
  ["images", "imagens"],
  ["description", "descricao"],
  ["features", "caracteristicas"],
  ["stock", "estoque"],
  ["featured", "destaque"],
  ["active", "ativo"],
];
const CAMPOS_ITEM_CARRINHO = [
  ["productId", "produtoId"],
  ["size", "tamanho"],
  ["quantity", "quantidade"],
];
const CAMPOS_ITEM_PEDIDO = [
  ...CAMPOS_ITEM_CARRINHO,
  ["name", "nome"],
  ["price", "preco"],
];
const CAMPOS_CLIENTE = [
  ["name", "nome"],
  ["phone", "telefone"],
];
const CAMPOS_ENDERECO = [
  ["street", "rua"],
  ["number", "numero"],
  ["complement", "complemento"],
  ["district", "bairro"],
  ["city", "cidade"],
  ["state", "estado"],
];
const CAMPOS_FRETE = [
  ["code", "codigo"],
  ["name", "nome"],
  ["price", "preco"],
  ["days", "dias"],
];
const CODIGOS_SITUACAO_PEDIDO = [
  ["pending-payment", "aguardando-pagamento"],
  ["paid", "pago"],
  ["preparing", "preparando"],
  ["pending-shipment", "aguardando-envio"],
  ["shipped", "enviado"],
  ["delivered", "entregue"],
  ["cancelled", "cancelado"],
];
const CODIGOS_SITUACAO_PAGAMENTO = [
  ["pending", "pendente"],
  ["approved", "aprovado"],
  ["cancelled", "cancelado"],
];
const CODIGOS_TIPO_DESTINO = [
  ["product", "produto"],
  ["order", "pedido"],
];
const CAMPOS_PEDIDO = [
  ["number", "numero"],
  ["createdAt", "criadoEm"],
  ["paymentMethod", "formaPagamento"],
  ["installments", "parcelas"],
  ["tracking", "rastreamento"],
  ["stockDeducted", "estoqueBaixado"],
  [
    "customer",
    "cliente",
    (valor, paraPortugues) =>
      converterRegistro(valor, CAMPOS_CLIENTE, paraPortugues),
  ],
  [
    "address",
    "endereco",
    (valor, paraPortugues) =>
      converterRegistro(valor, CAMPOS_ENDERECO, paraPortugues),
  ],
  [
    "items",
    "itens",
    (valor, paraPortugues) =>
      converterLista(valor, CAMPOS_ITEM_PEDIDO, paraPortugues),
  ],
  [
    "shipping",
    "frete",
    (valor, paraPortugues) =>
      converterRegistro(valor, CAMPOS_FRETE, paraPortugues),
  ],
  [
    "status",
    "situacao",
    (valor, paraPortugues) =>
      converterCodigo(valor, CODIGOS_SITUACAO_PEDIDO, paraPortugues),
  ],
  [
    "paymentStatus",
    "situacaoPagamento",
    (valor, paraPortugues) =>
      converterCodigo(valor, CODIGOS_SITUACAO_PAGAMENTO, paraPortugues),
  ],
];
const CAMPOS_NOTIFICACAO = [
  ["targetId", "destinoId"],
  ["title", "titulo"],
  ["message", "mensagem"],
  ["createdAt", "criadoEm"],
  ["read", "lida"],
  [
    "targetType",
    "tipoDestino",
    (valor, paraPortugues) =>
      converterCodigo(valor, CODIGOS_TIPO_DESTINO, paraPortugues),
  ],
];
const CAMPOS_LOJA = [
  ["mockCatalogVersion", "versaoCatalogoSimulado"],
  [
    "products",
    "produtos",
    (valor, paraPortugues) =>
      converterLista(valor, CAMPOS_PRODUTO, paraPortugues),
  ],
  [
    "retiredProducts",
    "produtosRetirados",
    (valor, paraPortugues) =>
      converterLista(valor, CAMPOS_PRODUTO, paraPortugues),
  ],
  [
    "orders",
    "pedidos",
    (valor, paraPortugues) =>
      converterLista(valor, CAMPOS_PEDIDO, paraPortugues),
  ],
  [
    "notifications",
    "notificacoes",
    (valor, paraPortugues) =>
      converterLista(valor, CAMPOS_NOTIFICACAO, paraPortugues),
  ],
  [
    "cart",
    "carrinho",
    (valor, paraPortugues) =>
      converterLista(valor, CAMPOS_ITEM_CARRINHO, paraPortugues),
  ],
];

export function interpretarDadosLoja(dadosSalvos) {
  return converterRegistro(dadosSalvos, CAMPOS_LOJA, true);
}

export function prepararDadosLojaParaArmazenamento(dadosLoja) {
  return converterRegistro(dadosLoja, CAMPOS_LOJA, false);
}

export function interpretarCarrinhoLegado(carrinhoSalvo) {
  return converterLista(carrinhoSalvo, CAMPOS_ITEM_CARRINHO, true);
}
