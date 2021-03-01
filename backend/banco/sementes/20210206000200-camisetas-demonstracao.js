const caminho = require("path");
const { readFile } = require("fs").promises;
const dados = require("../../../frontend/src/dados-simulados/camisetas.json");
const definirModelos = require("../../src/modelos/indice");
const criarServicoProdutos = require("../../src/servicos/produtos");
const { criarServicoImagens } = require("../../src/servicos/imagens");
const { TAMANHOS } = require("../../src/validacoes/produtos");

module.exports = {
  async up(interfaceBanco) {
    const banco = interfaceBanco.sequelize;
    if (!banco.models.Produto) definirModelos(banco);
    const ambiente = {
      diretorioImagens:
        process.env.DIRETORIO_IMAGENS &&
        caminho.resolve(__dirname, "../../..", process.env.DIRETORIO_IMAGENS),
    };
    const produtos = criarServicoProdutos(
      banco,
      criarServicoImagens(banco, ambiente),
    );
    const ativos = caminho.resolve(
      __dirname,
      "../../../frontend/src/recursos/imagens",
    );
    for (const dadosProduto of dados) {
      const { quantidades, imagem, ...produto } = dadosProduto;
      if (await banco.models.Produto.count({ where: { sku: produto.sku } }))
        continue;
      const foto = await readFile(
        caminho.join(ativos, caminho.basename(imagem)),
      );
      const estoque = Object.fromEntries(
        TAMANHOS.map((tamanho, indice) => [tamanho, quantidades[indice]]),
      );
      await produtos.salvar(
        null,
        {
          ...produto,
          estoque,
          imagem: "data:image/jpeg;base64," + foto.toString("base64"),
        },
        null,
      );
    }
  },
};
