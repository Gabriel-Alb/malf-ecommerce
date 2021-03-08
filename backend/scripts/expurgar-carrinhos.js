const { lerAmbiente, inteiro } = require("../src/configuracoes/ambiente");
const { conectarBanco } = require("../src/configuracoes/banco");
const expurgarCarrinhos = require("../src/servicos/expurgo-carrinhos");

async function executar() {
  if (!process.argv.includes("--executar") || !process.env.AMBIENTE) {
    throw new Error(
      "Defina AMBIENTE explicitamente e use npm run carrinhos:expurgar -- --executar.",
    );
  }
  const { nome, segredo } = lerAmbiente();
  const dias = inteiro(
    process.env.CARRINHO_RETENCAO_DIAS,
    30,
    "CARRINHO_RETENCAO_DIAS",
    1,
    3650,
  );
  const banco = conectarBanco(nome);
  try {
    const removidos = await expurgarCarrinhos(banco, segredo, dias);
    console.info(
      "Carrinhos visitantes removidos em " + nome + ": " + removidos,
    );
  } finally {
    await banco.close();
  }
}

executar().catch((erro) => {
  console.error(
    erro.name === "Error"
      ? erro.message
      : "Falha ao expurgar carrinhos. Os lotes concluídos foram preservados.",
  );
  process.exitCode = 1;
});
