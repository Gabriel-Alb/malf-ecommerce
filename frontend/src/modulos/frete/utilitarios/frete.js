import { somenteDigitos } from "@/compartilhado/utilitarios/validacao";

export function mascararCep(valor) {
  return somenteDigitos(valor)
    .slice(0, 8)
    .replace(/^(\d{5})(\d)/, "$1-$2");
}

export function cepValido(cep) {
  return /^\d{8}$/.test(cep) && cep !== "00000000";
}

export function prazoEntrega(dias) {
  if (dias === 0) return "No dia da postagem";
  return "Até " + dias + (dias === 1 ? " dia útil" : " dias úteis");
}

export function assinaturaComposicaoFrete(itens) {
  return JSON.stringify(
    itens
      .map(({ produto, variacaoId, tamanho, quantidade, disponivel }) =>
        JSON.stringify([
          produto.id,
          variacaoId,
          tamanho,
          quantidade,
          quantidade > disponivel,
        ]),
      )
      .sort(),
  );
}

export function selecionarFrete(cep, opcoes, codigoSelecionado) {
  if (!opcoes.length)
    throw new Error("Não encontramos opções de entrega para este CEP.");
  const selecao =
    opcoes.find((opcao) => opcao.codigo === codigoSelecionado) || opcoes[0];
  return { cep, opcoes, codigoSelecionado: selecao.codigo };
}

export function validarCep(valor) {
  const cep = somenteDigitos(valor);
  if (!cepValido(cep)) throw new Error("Informe um CEP válido com 8 dígitos.");
  return cep;
}
