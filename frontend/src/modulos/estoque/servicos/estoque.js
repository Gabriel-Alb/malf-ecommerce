export function criarServicoEstoque(http) {
  return {
    consultar: (id) =>
      http.solicitar(
        "/administracao/produtos/" + encodeURIComponent(id) + "/estoque",
      ),
    atualizar: (id, dados) =>
      http.solicitar(
        "/administracao/produtos/" + encodeURIComponent(id) + "/estoque",
        { metodo: "PUT", dados },
      ),
  };
}
