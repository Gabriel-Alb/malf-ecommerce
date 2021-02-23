import { CONTAS_DEMONSTRACAO } from "@/dados-simulados/contas";
import {
  lerJson,
  gravarJson,
} from "@/compartilhado/servicos/armazenamento-local";

export const CHAVE_ARMAZENAMENTO_SESSAO = "malf-session-v1";

function sessaoDaConta(conta) {
  if (!conta) return null;
  const { nome, email, perfil, emailVerificado = true } = conta;
  return { id: conta.id || email, nome, email, perfil, emailVerificado };
}

export function criarServicoAutenticacao(armazenamento) {
  let sessao = null;
  const contas = CONTAS_DEMONSTRACAO.map((conta) => ({ ...conta }));
  const codigos = new Map();
  let sessaoTemporaria = false;

  return {
    async lerSessao() {
      const email = lerJson(armazenamento, CHAVE_ARMAZENAMENTO_SESSAO);
      if (!sessaoTemporaria)
        sessao = sessaoDaConta(contas.find((conta) => conta.email === email));
      return sessao;
    },
    async obterCredenciaisDemonstracao(perfil) {
      const conta = CONTAS_DEMONSTRACAO.find((item) => item.perfil === perfil);
      if (!conta) throw new Error("Conta de demonstração indisponível.");
      const { email, senha } = conta;
      return { email, senha };
    },
    async entrar({ email, senha }) {
      const emailNormalizado = email.trim().toLowerCase();
      const conta = contas.find(
        (item) => item.email === emailNormalizado && item.senha === senha,
      );
      if (!conta) throw new Error("E-mail ou senha inválidos.");
      sessaoTemporaria = !CONTAS_DEMONSTRACAO.some(
        (item) => item.email === conta.email,
      );
      gravarJson(
        armazenamento,
        CHAVE_ARMAZENAMENTO_SESSAO,
        sessaoTemporaria ? null : conta.email,
      );
      sessao = sessaoDaConta(conta);
      return sessao;
    },
    async sair() {
      gravarJson(armazenamento, CHAVE_ARMAZENAMENTO_SESSAO, null);
      sessao = null;
      sessaoTemporaria = false;
    },
    async cadastrar({ nome, email, senha }) {
      const normalizado = email.trim().toLowerCase();
      if (contas.some((conta) => conta.email === normalizado))
        throw new Error("Não foi possível cadastrar este e-mail.");
      contas.push({
        id: normalizado,
        nome,
        email: normalizado,
        senha,
        perfil: "cliente",
        emailVerificado: false,
      });
      codigos.set("verificacao-demo", normalizado);
      return {
        mensagem:
          "Cadastro temporário criado. Código de verificação da demonstração: verificacao-demo.",
      };
    },
    async recuperar({ email }) {
      const conta = contas.find(
        (item) => item.email === email.trim().toLowerCase(),
      );
      if (
        conta &&
        !CONTAS_DEMONSTRACAO.some((item) => item.email === conta.email)
      ) {
        codigos.set("redefinicao-demo", conta.email);
      }
      return {
        mensagem:
          "Solicitação simulada. Para contas criadas nesta aba, use o código redefinicao-demo.",
      };
    },
    async redefinir({ codigo, senha }) {
      const conta =
        codigo === "redefinicao-demo" &&
        contas.find((item) => item.email === codigos.get(codigo));
      if (!conta) throw new Error("Código inválido ou expirado.");
      conta.senha = senha;
      codigos.delete(codigo);
    },
    async verificar({ codigo }) {
      const conta =
        codigo === "verificacao-demo" &&
        contas.find((item) => item.email === codigos.get(codigo));
      if (!conta) throw new Error("Código inválido ou expirado.");
      conta.emailVerificado = true;
      if (sessao && sessao.email === conta.email) sessao = sessaoDaConta(conta);
      codigos.delete(codigo);
    },
    async reenviarVerificacao() {
      if (!sessao) throw new Error("Entre para verificar seu e-mail.");
      codigos.set("verificacao-demo", sessao.email);
      return { mensagem: "Código da demonstração: verificacao-demo." };
    },
    async editarPerfil({ nome }) {
      if (!sessao) throw new Error("Entre para editar seu perfil.");
      const conta = contas.find((item) => item.email === sessao.email);
      conta.nome = nome;
      sessao = sessaoDaConta(conta);
      return sessao;
    },
    async alterarSenha({ senhaAtual, senha, confirmacaoSenha }) {
      const conta =
        sessao && contas.find((item) => item.email === sessao.email);
      if (!conta || conta.senha !== senhaAtual)
        throw new Error("A senha atual está incorreta.");
      if (senha !== confirmacaoSenha)
        throw new Error("As senhas devem ser iguais.");
      conta.senha = senha;
      await this.sair();
    },
    iniciarSocial() {
      throw new Error(
        "Google e Apple ficam disponíveis quando a API for configurada.",
      );
    },
    exigirAdministrador() {
      if (!sessao || sessao.perfil !== "administrador")
        throw new Error("Acesso restrito à administração.");
    },
  };
}
