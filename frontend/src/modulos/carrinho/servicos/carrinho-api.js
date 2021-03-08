import { prepararProduto } from "@/modulos/produtos/servicos/catalogo";

export function normalizarCarrinho(carrinho) {
  return {
    ...carrinho,
    itens: carrinho.itens.map((item) => ({
      ...item,
      produto: prepararProduto(item.produto),
    })),
  };
}

export function criarServicoCarrinhoApi(http) {
  async function alterar(caminho, metodo, dados) {
    const carrinho = await http.solicitar(
      "/carrinho" + (caminho ? "/" + caminho : ""),
      { metodo, dados },
    );
    return { dadosLoja: { carrinhoApi: normalizarCarrinho(carrinho) } };
  }
  const dadosItem = ({ produtoId, tamanho, variacaoId, quantidade }) => ({
    produtoId,
    tamanho,
    variacaoId,
    quantidade,
  });
  return {
    carregar: async () => normalizarCarrinho(await http.solicitar("/carrinho")),
    sincronizar: () => alterar("sincronizacao", "POST"),
    adicionarItem: (dados) => alterar("itens", "POST", dadosItem(dados)),
    definirQuantidade: ({ linhaId, quantidade }) =>
      alterar("itens/" + encodeURIComponent(linhaId), "PATCH", { quantidade }),
    removerItem: ({ linhaId }) =>
      alterar("itens/" + encodeURIComponent(linhaId), "DELETE"),
    esvaziar: () => alterar("", "DELETE"),
    aplicarCupom: (codigo) => alterar("cupom", "PUT", { codigo }),
    removerCupom: () => alterar("cupom", "DELETE"),
    async resumir(dados, sinal) {
      const resumo = await http.solicitar("/checkout/revisoes", {
        metodo: "POST",
        dados,
        sinal,
      });
      return resumo.itens ? normalizarCarrinho(resumo) : resumo;
    },
  };
}
