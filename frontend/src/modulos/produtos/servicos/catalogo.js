import { somarEstoque } from "../utilitarios/produtos";
import { enderecoImagemSeguro } from "@/compartilhado/utilitarios/endereco-seguro";

export function prepararProduto(produto) {
  return {
    ...produto,
    imagem: enderecoImagemSeguro(produto.imagem),
    imagens: (produto.imagens || []).map(enderecoImagemSeguro).filter(Boolean),
    caracteristicas: produto.caracteristicas || [],
    estoque: produto.estoque || {},
    variacoes: produto.variacoes || [],
  };
}

export function criarServicoCatalogo(http, fonteDados) {
  return {
    async listar(filtros = {}, sinal) {
      if (http) {
        const pagina = await http.solicitar("/produtos", {
          parametros: filtros,
          sinal,
        });
        return { ...pagina, itens: pagina.itens.map(prepararProduto) };
      }
      const {
        pagina = 1,
        porPagina = 12,
        busca,
        categoria,
        cor,
        tamanho,
        disponivel,
        ordem,
        destaque,
      } = filtros;
      const normalizar = (valor) =>
        String(valor || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase();
      const termo = normalizar(busca).trim();
      const { produtos, categorias } = await fonteDados.carregar();
      const itens = produtos.filter((produto) => {
        if (
          !produto.ativo ||
          produto.publicado === false ||
          (destaque && !produto.destaque) ||
          (categorias || []).some(
            (item) => item.id === produto.categoria && item.ativo === false,
          ) ||
          (categoria && produto.categoria !== categoria) ||
          (termo && !normalizar(produto.nome).includes(termo))
        )
          return false;
        if (!cor && !tamanho)
          return (
            disponivel === undefined || somarEstoque(produto) > 0 === disponivel
          );
        const grade =
          produto.variacoes && produto.variacoes.length
            ? produto.variacoes
            : Object.entries(produto.estoque).map(([tamanho, estoque]) => ({
                cor: produto.cor,
                tamanho,
                estoque,
              }));
        const linhas = grade.filter(
          (item) =>
            item.ativo !== false &&
            (!tamanho || item.tamanho === tamanho) &&
            (!cor || normalizar(item.cor) === normalizar(cor)),
        );
        return (
          linhas.length > 0 &&
          (disponivel === undefined ||
            linhas.some((item) => item.estoque > 0) === disponivel)
        );
      });
      if (ordem === "crescente") itens.sort((a, b) => a.preco - b.preco);
      if (ordem === "decrescente") itens.sort((a, b) => b.preco - a.preco);
      return {
        itens: itens
          .slice((pagina - 1) * porPagina, pagina * porPagina)
          .map(prepararProduto),
        pagina,
        porPagina,
        total: itens.length,
      };
    },
    async consultar(id, sinal) {
      if (http)
        return prepararProduto(
          await http.solicitar("/produtos/" + encodeURIComponent(id), {
            sinal,
          }),
        );
      const { produtos, categorias } = await fonteDados.carregar();
      const produto = produtos.find(
        (item) =>
          item.ativo &&
          item.publicado !== false &&
          String(item.id) === String(id) &&
          !(categorias || []).some(
            (categoria) =>
              categoria.id === item.categoria && categoria.ativo === false,
          ),
      );
      return produto ? prepararProduto(produto) : null;
    },
  };
}
