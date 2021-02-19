export function criarServicoSessaoApi(http) {
  function enviar(caminho, dados) {
    return http.solicitar("/autenticacao/" + caminho, {
      metodo: "POST",
      dados,
      ignorarExpiracao: true,
    });
  }
  return {
    async lerSessao() {
      try {
        const { sessao } = await http.solicitar("/autenticacao/sessao", {
          ignorarExpiracao: true,
        });
        return sessao || null;
      } catch (erro) {
        if (erro.estadoHttp === 401) {
          http.invalidarCsrf();
          return null;
        }
        throw erro;
      }
    },
    async entrar(credenciais) {
      const { sessao } = await enviar("entrar", credenciais);
      http.invalidarCsrf();
      return sessao;
    },
    async sair() {
      try {
        await enviar("sair");
      } catch (erro) {
        if (erro.estadoHttp !== 401) throw erro;
      }
      http.invalidarCsrf();
    },
    cadastrar: (dados) => enviar("cadastro", dados),
    recuperar: (dados) => enviar("recuperacao", dados),
    async redefinir(dados) {
      await enviar("redefinicao", dados);
      http.invalidarCsrf();
    },
    verificar: (dados) => enviar("verificacao", dados),
    reenviarVerificacao: () =>
      http.solicitar("/autenticacao/verificacao/reenviar", { metodo: "POST" }),
    iniciarSocial(provedor) {
      if (!["google", "apple"].includes(provedor))
        throw new Error("Provedor de acesso inválido.");
      return http.endereco("/autenticacao/" + provedor + "/inicio");
    },
  };
}
