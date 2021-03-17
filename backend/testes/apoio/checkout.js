const { randomBytes } = require("crypto");
const { prepararLoja } = require("./carrinho");
const { cotacao, consultarCep, rastreamento } = require("./provedores-frete");

const endereco = {
  rua: "Praça da Sé",
  numero: "10",
  bairro: "Sé",
  cidade: "São Paulo",
  estado: "SP",
  cep: "01001000",
};

function prepararCheckout({ configuracao = {}, provedores = {} } = {}) {
  const loja = prepararLoja({
    configuracao: {
      CORREIOS_CEP_ORIGEM: "01310100",
      FRETE_EMBALAGEM_PESO_GR: "100",
      FRETE_EMBALAGEM_ESPESSURA_MM: "10",
      ...configuracao,
    },
    provedores: {
      transporteCorreios: {
        cotar: async () => cotacao,
        rastrear: async () => rastreamento,
      },
      consultaCep: consultarCep,
      ...provedores,
    },
  });

  loja.cupom = (atributos = {}) =>
    loja.modelos.Cupom.create({
      codigo: "QA-" + randomBytes(6).toString("hex").toUpperCase(),
      descontoCentavos: 2000,
      minimoCentavos: 10000,
      ...atributos,
    });

  loja.compra = async ({
    oferta,
    cupom,
    quantidade = 1,
    usuario,
    enderecoManual = false,
  } = {}) => {
    oferta =
      oferta ||
      (await loja.produto(
        { pesoGr: 200, comprimentoMm: 200, larguraMm: 160, alturaMm: 20 },
        {
          cor: "Preta",
          tamanho: "M",
          sku: "VAR-" + randomBytes(6).toString("hex"),
        },
      ));
    usuario = usuario || (await loja.conta());
    const navegador = await loja.navegador();
    await navegador.entrar(usuario);
    const contato = enderecoManual
      ? { endereco }
      : {
          enderecoId: (
            await navegador.enviar("post", "/enderecos", endereco).expect(201)
          ).body.id,
        };
    const adicionar = () =>
      navegador.adicionar({ ...oferta.escolha, quantidade }).expect(201);
    const cotar = () =>
      navegador.enviar(
        "post",
        "/fretes/cotacoes",
        enderecoManual ? { cep: endereco.cep } : contato,
      );
    const revisar = (id) =>
      navegador.enviar("post", "/checkout/revisoes", {
        ...contato,
        cotacaoId: id,
        codigoFrete: "pac",
      });
    const confirmar = (id, chave = randomBytes(16).toString("hex")) =>
      navegador
        .enviar("post", "/pedidos", { resumoId: id })
        .set("Idempotency-Key", chave);

    await adicionar();
    if (cupom)
      await navegador
        .enviar("put", "/carrinho/cupom", { codigo: cupom.codigo })
        .expect(200);
    const { body: entrega } = await cotar().expect(200);
    const revisarCompra = async () =>
      (await revisar(entrega.id).expect(201)).body;
    return {
      ...oferta,
      usuario,
      navegador,
      contato,
      adicionar,
      entrega,
      cotar,
      revisar,
      revisarCompra,
      confirmar,
    };
  };

  return loja;
}

module.exports = { prepararCheckout, endereco };
