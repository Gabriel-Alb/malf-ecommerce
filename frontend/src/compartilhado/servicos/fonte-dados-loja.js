import { lerJson, gravarJson } from "./armazenamento-local";
import {
  interpretarCarrinhoLegado,
  interpretarDadosLoja,
  prepararDadosLojaParaArmazenamento,
} from "./formato-armazenamento-loja";

export const CHAVE_ARMAZENAMENTO_LOJA = "malf-commerce-v1";
const CHAVE_CARRINHO_LEGADO = "malf-cart";

function lerDadosSalvos(armazenamento) {
  const salvo = interpretarDadosLoja(
    lerJson(armazenamento, CHAVE_ARMAZENAMENTO_LOJA),
  );
  return salvo &&
    [
      "produtos",
      "produtosRetirados",
      "pedidos",
      "notificacoes",
      "carrinho",
    ].every((chave) => Array.isArray(salvo[chave]))
    ? salvo
    : null;
}

export function criarFonteDadosLoja(
  armazenamento,
  gerenciadorBloqueios,
  criarDadosIniciaisLoja,
  atualizarDadosSalvos = (dadosLoja) => dadosLoja,
) {
  let atual;

  function carregarDadosRecentes() {
    const salvo = lerDadosSalvos(armazenamento);
    atual = salvo
      ? atualizarDadosSalvos(salvo)
      : atual ||
        criarDadosIniciaisLoja(
          interpretarCarrinhoLegado(
            lerJson(armazenamento, CHAVE_CARRINHO_LEGADO),
          ),
        );
    return atual;
  }

  return {
    async carregar({ reiniciar = false } = {}) {
      if (reiniciar) atual = null;
      return carregarDadosRecentes();
    },
    async executarTransacao(atualizar) {
      const executar = () => {
        const anterior = carregarDadosRecentes();
        const { alteracoes, resultado } = atualizar(anterior);
        const dadosLoja = { ...anterior, ...alteracoes };
        gravarJson(
          armazenamento,
          CHAVE_ARMAZENAMENTO_LOJA,
          prepararDadosLojaParaArmazenamento(dadosLoja),
        );
        atual = dadosLoja;
        return { dadosLoja, resultado };
      };
      // Serializa as gravações entre abas quando o navegador disponibiliza a API Web Locks.
      return gerenciadorBloqueios
        ? gerenciadorBloqueios.request(CHAVE_ARMAZENAMENTO_LOJA, executar)
        : executar();
    },
  };
}
