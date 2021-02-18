const readline = require("readline");
const bcrypt = require("bcrypt");
const { conectarBanco } = require("../src/configuracoes/banco");
const { lerAmbiente } = require("../src/configuracoes/ambiente");
const definirModelos = require("../src/modelos/indice");
const { validarCadastro } = require("../src/validacoes/autenticacao");
const { CUSTO_BCRYPT } = require("../src/servicos/autenticacao");

async function criarPrimeiroAdministrador(banco, dados) {
  const Usuario = banco.models.Usuario || definirModelos(banco).Usuario;
  const { nome, email, senha } = validarCadastro(dados);
  const senhaHash = await bcrypt.hash(senha, CUSTO_BCRYPT);
  return banco.transaction(async (transaction) => {
    await banco.query("LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE", {
      transaction,
    });
    if (
      await Usuario.findOne({ where: { perfil: "administrador" }, transaction })
    ) {
      throw new Error("Já existe um administrador.");
    }
    if (await Usuario.findOne({ where: { email }, transaction })) {
      throw new Error("Use um e-mail novo e controlado pelo operador.");
    }
    // A identidade do administrador é verificada pelo operador que tem acesso de escrita ao banco.
    return Usuario.create(
      {
        nome,
        email,
        senhaHash,
        perfil: "administrador",
        emailVerificadoEm: new Date(),
      },
      { transaction },
    );
  });
}

function lerSenha(rotulo) {
  return new Promise((resolver, rejeitar) => {
    const entrada = process.stdin;
    let senha = "";
    process.stdout.write(rotulo);
    readline.emitKeypressEvents(entrada);
    entrada.setRawMode(true);
    entrada.resume();
    function receber(texto, tecla) {
      if (
        tecla.name === "return" ||
        tecla.name === "enter" ||
        (tecla.ctrl && tecla.name === "c")
      ) {
        entrada.removeListener("keypress", receber);
        entrada.setRawMode(false);
        entrada.pause();
        process.stdout.write("\n");
        if (tecla.ctrl) rejeitar(new Error("Operação interrompida."));
        else resolver(senha);
      } else if (tecla.name === "backspace") {
        senha = Array.from(senha).slice(0, -1).join("");
      } else if (
        texto &&
        !tecla.ctrl &&
        !tecla.meta &&
        !texto.startsWith("\x1b")
      ) {
        senha += texto;
      }
    }
    entrada.on("keypress", receber);
  });
}

async function executar() {
  if (!process.stdin.isTTY)
    throw new Error("Execute o comando num terminal interativo.");
  const [email, ...partesNome] = process.argv.slice(2);
  if (!email || !partesNome.length)
    throw new Error("Uso: npm run conta:administrador -- <email> <nome>");
  const ambiente = lerAmbiente();
  const senha = await lerSenha("Senha do administrador: ");
  const confirmacaoSenha = await lerSenha("Repita a senha: ");
  const banco = conectarBanco(ambiente.nome);
  try {
    await criarPrimeiroAdministrador(banco, {
      nome: partesNome.join(" "),
      email,
      senha,
      confirmacaoSenha,
    });
    console.info("Primeiro administrador criado.");
  } finally {
    await banco.close();
  }
}

if (require.main === module) {
  executar().catch((erro) => {
    const mensagem =
      erro.name === "Error"
        ? erro.message
        : "Confira o banco, as migrações e os dados de cadastro.";
    console.error("Não foi possível criar o administrador. " + mensagem);
    process.exitCode = 1;
  });
}

module.exports = criarPrimeiroAdministrador;
