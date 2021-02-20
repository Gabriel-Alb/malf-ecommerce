export function criarServicoUsuarios(http, sessaoDemonstracao) {
  return {
    async alterarSenha(dados) {
      if (!http) return sessaoDemonstracao.alterarSenha(dados);
      await http.solicitar("/usuarios/me/senha", { metodo: "PATCH", dados });
      http.invalidarCsrf();
    },
    consultar: () =>
      http ? http.solicitar("/usuarios/me") : sessaoDemonstracao.lerSessao(),
    atualizar: (dados) =>
      http
        ? http.solicitar("/usuarios/me", { metodo: "PATCH", dados })
        : sessaoDemonstracao.editarPerfil(dados),
  };
}
