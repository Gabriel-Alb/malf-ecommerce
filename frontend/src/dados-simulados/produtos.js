import { TAMANHOS_PRODUTO } from "@/modulos/produtos/utilitarios/produtos";
import CATALOGO from "./camisetas.json";
import camisetaBranca from "@/recursos/imagens/camiseta-branca-estampada.jpg";
import camisetaPreta from "@/recursos/imagens/camiseta-preta-estampada.jpg";

const IMAGENS_CATALOGO_LEGADAS = new Map([
  ["tee-white-printed", camisetaBranca],
  ["tee-black-printed", camisetaPreta],
]);

function atualizarUrlImagem(url) {
  const nomeLegado =
    typeof url === "string" &&
    /(?:^|\/)img\/(tee-[a-z-]+)\.[a-f0-9]{8}\.jpg$/.exec(url);
  return nomeLegado ? IMAGENS_CATALOGO_LEGADAS.get(nomeLegado[1]) || url : url;
}

export function atualizarImagensCatalogo(produto) {
  const imagem = atualizarUrlImagem(produto.imagem);
  const imagens = Array.isArray(produto.imagens)
    ? produto.imagens.map(atualizarUrlImagem)
    : produto.imagens;
  return { ...produto, imagem, imagens };
}

const IMAGENS_CATALOGO = {
  "camiseta-branca-estampada.jpg": camisetaBranca,
  "camiseta-preta-estampada.jpg": camisetaPreta,
};

export function produtosIniciais() {
  return CATALOGO.map(({ quantidades, ...produto }) => ({
    ...produto,
    ativo: true,
    imagem: IMAGENS_CATALOGO[produto.imagem],
    caracteristicas: [...produto.caracteristicas],
    imagens: [],
    estoque: Object.fromEntries(
      TAMANHOS_PRODUTO.map((tamanho, indice) => [tamanho, quantidades[indice]]),
    ),
  }));
}
