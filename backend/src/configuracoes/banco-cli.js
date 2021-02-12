const { configuracaoBanco } = require("./banco");

module.exports = {
  get development() {
    return configuracaoBanco("desenvolvimento");
  },
  get desenvolvimento() {
    return configuracaoBanco("desenvolvimento");
  },
  get demonstracao() {
    return configuracaoBanco("demonstracao");
  },
  get test() {
    return configuracaoBanco("teste");
  },
  get teste() {
    return configuracaoBanco("teste");
  },
};
