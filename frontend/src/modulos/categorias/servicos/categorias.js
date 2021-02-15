import { CATEGORIAS_PRODUTO } from "@/modulos/produtos/utilitarios/produtos";

export function criarServicoCategorias(http, colecao) {
  async function listar() {
    if (http) return http.solicitar("/categorias");
    return (await colecao.carregar()).categorias || CATEGORIAS_PRODUTO;
  }
  return {
    listar,
    salvar: async ({ id, rotulo, ativo, novo }) => {
      if (http)
        return http.solicitar(
          "/administracao/categorias" +
            (novo ? "" : "/" + encodeURIComponent(id)),
          {
            metodo: novo ? "POST" : "PUT",
            dados: { id, rotulo, ativo },
          },
        );
      return (
        await colecao.executarTransacao((dados) => {
          const categorias = dados.categorias || CATEGORIAS_PRODUTO;
          if (novo && categorias.some((item) => item.id === id))
            throw new Error("Já existe uma categoria com este identificador.");
          if (
            categorias.some(
              (item) =>
                item.id !== id &&
                item.rotulo.toLowerCase() === rotulo.toLowerCase(),
            )
          ) {
            throw new Error("Já existe uma categoria com este nome.");
          }
          const categoria = { id, rotulo, ativo };
          return {
            alteracoes: {
              categorias: [
                ...categorias.filter((item) => item.id !== id),
                categoria,
              ],
            },
            resultado: categoria,
          };
        })
      ).resultado;
    },
    remover: async (id) => {
      if (http)
        return http.solicitar(
          "/administracao/categorias/" + encodeURIComponent(id),
          { metodo: "DELETE" },
        );
      return colecao.executarTransacao((dados) => {
        if (dados.produtos.some((item) => item.categoria === id))
          throw new Error("A categoria possui produtos cadastrados.");
        return {
          alteracoes: {
            categorias: (dados.categorias || CATEGORIAS_PRODUTO).filter(
              (item) => item.id !== id,
            ),
          },
        };
      });
    },
  };
}
