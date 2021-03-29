const { lerAmbiente } = require("../src/configuracoes/ambiente");
const { conectarBanco } = require("../src/configuracoes/banco");
const {
  BLOQUEIOS,
  executarComBloqueio,
} = require("../src/servicos/rotinas-financeiras");
const definirModelos = require("../src/modelos/indice");
const criarServicoPedidos = require("../src/servicos/pedidos");
const { criarServicoPagamentos } = require("../src/servicos/pagamentos");

async function executar() {
  if (!process.argv.includes("--executar") || !process.env.AMBIENTE) {
    throw new Error(
      "Defina AMBIENTE explicitamente e use npm run pagamentos:reconciliar -- --executar.",
    );
  }
  const ambiente = lerAmbiente();
  if (!ambiente.pagamento.habilitado) {
    console.info(
      "Pagamentos desabilitados. Nenhuma consulta ao fornecedor foi realizada.",
    );
    return;
  }
  const banco = conectarBanco(ambiente.nome);
  try {
    definirModelos(banco);
    const pagamentos = criarServicoPagamentos(
      banco,
      criarServicoPedidos(banco),
      ambiente,
    );
    const resultado = await executarComBloqueio(
      banco,
      BLOQUEIOS.reconciliacao,
      () =>
        pagamentos.reconciliar((tipo, registro, codigo) =>
          console.error(tipo, registro, codigo),
        ),
    );
    if (resultado === undefined)
      return console.info("Conciliação já em execução.");
    console.info(JSON.stringify(resultado));
    if (resultado.erros) process.exitCode = 1;
  } finally {
    await banco.close();
  }
}

executar().catch((erro) => {
  console.error(
    erro.name === "Error" ? erro.message : "Falha ao reconciliar pagamentos.",
  );
  process.exitCode = 1;
});
