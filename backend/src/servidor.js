const criarAplicacao = require("./aplicacao");
const agendarRotina = require("./utilitarios/agendar-rotina");
const { criarProcessadorEmails } = require("./servicos/notificacoes-email");
const { lerAmbiente } = require("./configuracoes/ambiente");
const { ArmazenamentoSessoes } = require("./configuracoes/sessao");
const { conectarBanco, configuracaoBanco } = require("./configuracoes/banco");
const { criarServicoImagens } = require("./servicos/imagens");
const { iniciarRotinasFinanceiras } = require("./servicos/rotinas-financeiras");
const { criarTransportadorEmail } = require("./servicos/emails");

async function iniciar() {
  let ambiente;
  let transporteEmail;
  try {
    ambiente = lerAmbiente();
    configuracaoBanco(ambiente.nome);
    transporteEmail = criarTransportadorEmail(ambiente.emails);
  } catch (erro) {
    console.error(erro.message);
    process.exitCode = 1;
    return;
  }

  const banco = conectarBanco(ambiente.nome);
  try {
    await banco.authenticate();
    await banco.query(
      "SELECT id, dados, expira_em, revogado_em FROM sessoes LIMIT 0",
    );
    await banco.query("SELECT versao_sessao FROM usuarios LIMIT 0");
    await banco.query("SELECT chave FROM limites_autenticacao LIMIT 0");
    await banco.query("SELECT id, estado FROM fila_emails LIMIT 0");
    await banco.query(
      "SELECT destinatario, principal, versao FROM enderecos LIMIT 0",
    );
    await banco.query(
      "SELECT publicado, excluido_em, minusculas_catalogo(nome) FROM produtos LIMIT 0",
    );
    await banco.query(
      "SELECT i.preco_centavos, c.maximo_usos_por_cliente FROM itens_carrinhos i CROSS JOIN cupons c LIMIT 0",
    );
  } catch {
    await banco.close();
    console.error(
      "Falha ao verificar o PostgreSQL. Confira a conexão e execute as migrações.",
    );
    process.exitCode = 1;
    return;
  }

  const armazenamentoSessao = new ArmazenamentoSessoes(
    banco,
    ambiente.duracaoSessao,
  );
  const aplicacao = criarAplicacao({
    ambiente,
    armazenamentoSessao,
    banco,
  });
  const emails = criarProcessadorEmails(banco, ambiente, transporteEmail);
  const imagens = criarServicoImagens(banco, ambiente);
  const limparImagens = () =>
    imagens
      .limparOrfaos()
      .catch(() => console.error("Falha ao limpar imagens órfãs."));
  let pararRotinas = async () => {};
  const servidor = aplicacao.listen(ambiente.porta, ambiente.host, () => {
    const pararFinanceiro = iniciarRotinasFinanceiras(banco, ambiente);
    const pararEmails = agendarRotina(ambiente.emails.intervaloMs, emails.processarFila,
      () => console.error("Falha na rotina de processamento de e-mails."));
    pararRotinas = () => Promise.all([pararFinanceiro(), pararEmails()]);
    limparImagens();
    console.info("Modo de e-mail da MALF: " + transporteEmail.modo + ".");
    console.info(
      "API MALF ouvindo em " + ambiente.host + ":" + ambiente.porta + ".",
    );
  });
  const limpeza = setInterval(() => {
    Promise.all([
      armazenamentoSessao.limparExpiradas(),
      limparImagens(),
      banco.query(
        "DELETE FROM limites_autenticacao WHERE expira_em <= CURRENT_TIMESTAMP",
      ),
      banco.query(
        "DELETE FROM transacoes_sociais WHERE expira_em <= CURRENT_TIMESTAMP",
      ),
    ]).catch(() =>
      console.error("Falha ao limpar sessões ou contadores expirados."),
    );
  }, 3600000);
  limpeza.unref();

  servidor.once("error", () => {
    clearInterval(limpeza);
    console.error("Não foi possível abrir a porta HTTP da API.");
    process.exitCode = 1;
    pararRotinas()
      .then(() => banco.close())
      .catch(() => {});
  });
  function encerrar() {
    clearInterval(limpeza);
    const rotinas = pararRotinas();
    servidor.close(() =>
      rotinas
        .then(() => banco.close())
        .catch(() => {
          process.exitCode = 1;
        }),
    );
  }
  process.once("SIGINT", encerrar);
  process.once("SIGTERM", encerrar);
}

iniciar().catch(() => {
  console.error("Falha ao inicializar a API MALF.");
  process.exitCode = 1;
});
