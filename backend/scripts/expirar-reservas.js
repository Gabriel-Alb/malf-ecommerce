const { lerAmbiente } = require("../src/configuracoes/ambiente");
const { conectarBanco } = require("../src/configuracoes/banco");
const {
  BLOQUEIOS,
  executarComBloqueio,
} = require("../src/servicos/rotinas-financeiras");
const definirModelos = require("../src/modelos/indice");
const criarServicoPedidos = require("../src/servicos/pedidos");

async function executar() {
  if (!process.argv.includes("--executar") || !process.env.AMBIENTE) {
    throw new Error(
      "Defina AMBIENTE explicitamente e use npm run pedidos:expirar -- --executar.",
    );
  }
  const { nome } = lerAmbiente();
  const banco = conectarBanco(nome);
  try {
    definirModelos(banco);
    const expirados = await executarComBloqueio(
      banco,
      BLOQUEIOS.expiracao,
      () => criarServicoPedidos(banco).expirar(),
    );
    if (expirados === undefined)
      return console.info("Expiração já em execução.");
    console.info("Pedidos expirados em " + nome + ": " + expirados);
  } finally {
    await banco.close();
  }
}

executar().catch((erro) => {
  console.error(
    erro.name === "Error"
      ? erro.message
      : "Falha ao expirar pedidos. As transações concluídas foram preservadas.",
  );
  process.exitCode = 1;
});
