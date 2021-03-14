import { validarCep } from "../utilitarios/frete";
import { cotarFrete } from "./frete";

export function criarServicoEntrega(http, fonteDados, autenticacao) {
  return {
    async cotar(
      { cep: valor, produtoId, variacaoId, tamanho, enderecoId },
      sinal,
    ) {
      const cep = validarCep(valor);
      if (http) {
        const dados = { cep };
        if (produtoId != null) dados.produtoId = produtoId;
        if (enderecoId != null) dados.enderecoId = enderecoId;
        if (tamanho) dados.tamanho = tamanho;
        if (variacaoId != null) dados.variacaoId = variacaoId;
        return http.solicitar("/fretes/cotacoes", {
          metodo: "POST",
          dados,
          sinal,
        });
      }
      return { id: "simulacao-" + cep, opcoes: await cotarFrete(cep, sinal) };
    },
    selecionar(dados, sinal) {
      return http.solicitar("/carrinho/resumo", {
        metodo: "POST",
        dados,
        sinal,
      });
    },
    async rastrear(id, sinal) {
      if (http)
        return http.solicitar(
          "/pedidos/" + encodeURIComponent(id) + "/rastreamento",
          { sinal },
        );
      const sessao = await autenticacao.lerSessao();
      const { pedidos } = await fonteDados.carregar();
      const pedido =
        sessao &&
        pedidos.find(
          (item) =>
            String(item.id) === String(id) && item.usuarioId === sessao.id,
        );
      if (!pedido) throw new Error("Pedido não encontrado.");
      return {
        codigo: pedido.rastreamento,
        eventos: pedido.rastreamento
          ? [
              {
                descricao: "Código cadastrado na demonstração.",
                ocorridoEm: pedido.criadoEm,
              },
            ]
          : [],
      };
    },
  };
}
