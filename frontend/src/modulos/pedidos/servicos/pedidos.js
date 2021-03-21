import { montarItensCarrinho } from "@/modulos/carrinho/utilitarios/carrinho";
import {
  calcularTotalPedido,
  calcularSubtotalCentavos,
} from "@/compartilhado/utilitarios/valores-monetarios";
import { buscarPedido, SITUACOES_PEDIDO } from "../utilitarios/pedidos";
import { criarNotificacao } from "@/modulos/notificacoes/utilitarios/notificacao";
import { alterarEstoque } from "@/modulos/produtos/utilitarios/estoque";
import { opcoesFrete } from "@/modulos/frete/servicos/frete";

function notificacaoPedido(pedido, titulo, mensagem) {
  return criarNotificacao(
    "pedido",
    pedido.id,
    titulo,
    pedido.numero + " · " + mensagem,
  );
}

function registrarPedido(
  dadosLoja,
  { cliente, endereco, frete, formaPagamento, parcelas, usuarioId, cupom },
) {
  const itens = montarItensCarrinho(dadosLoja.carrinho, dadosLoja.produtos).map(
    ({ produto, tamanho, quantidade, variacaoId, cor, preco }) => ({
      produtoId: produto.id,
      nome: produto.nome,
      sku: produto.sku,
      preco,
      tamanho,
      quantidade,
      variacaoId,
      cor,
    }),
  );
  if (!itens.length) throw new Error("Seu carrinho está vazio.");
  const modalidade =
    frete &&
    opcoesFrete(endereco.cep).find((opcao) => opcao.codigo === frete.codigo);
  if (!modalidade) throw new Error("Selecione a modalidade de entrega.");

  const pendente = ["pix", "boleto"].includes(formaPagamento);
  const estoqueAtualizado = alterarEstoque(dadosLoja, itens, -1);
  const { produtos, produtosRetirados, notificacoes } = pendente
    ? { ...dadosLoja, notificacoes: [] }
    : estoqueAtualizado;
  const subtotal = calcularSubtotalCentavos(itens);
  const desconto = cupom === "MALF10" ? Math.round(subtotal / 10) : 0;
  const id =
    Math.max(1000, ...dadosLoja.pedidos.map((pedido) => pedido.id)) + 1;
  const pedido = {
    id,
    usuarioId,
    numero: "MALF-" + id,
    criadoEm: new Date().toISOString(),
    cliente: {
      nome: cliente.nome,
      email: cliente.email,
      telefone: cliente.telefone,
    },
    endereco: {
      cep: endereco.cep,
      rua: endereco.rua,
      numero: endereco.numero,
      complemento: endereco.complemento,
      bairro: endereco.bairro,
      cidade: endereco.cidade,
      estado: endereco.estado,
    },
    itens,
    frete: modalidade,
    formaPagamento,
    parcelas,
    desconto: desconto / 100,
    total: calcularTotalPedido(subtotal - desconto, modalidade.preco),
    situacaoPagamento: pendente ? "pendente" : "aprovado",
    situacao: pendente ? "aguardando-pagamento" : "pago",
    rastreamento: "",
    estoqueBaixado: !pendente,
  };

  return {
    resultado: pedido,
    alteracoes: {
      produtos,
      produtosRetirados,
      carrinho: [],
      pedidos: [pedido, ...dadosLoja.pedidos],
      notificacoes: [
        notificacaoPedido(pedido, "Nova venda realizada", pedido.cliente.nome),
        ...(!pendente
          ? [
              notificacaoPedido(
                pedido,
                "Pagamento aprovado",
                "Pagamento confirmado na simulação.",
              ),
            ]
          : []),
        ...notificacoes,
        ...dadosLoja.notificacoes,
      ],
    },
  };
}

function atualizarPedido(dadosLoja, { id, situacao, rastreamento }) {
  const pedido = buscarPedido(dadosLoja.pedidos, id);
  if (!pedido) throw new Error("Pedido não encontrado.");
  if (!SITUACOES_PEDIDO.some((opcao) => opcao.id === situacao))
    throw new Error("Selecione um status válido.");
  if (pedido.situacao === "cancelado" && situacao !== pedido.situacao)
    throw new Error("Este pedido já foi cancelado.");
  const codigo = rastreamento.trim().toUpperCase();
  if (codigo && !/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(codigo))
    throw new Error("Informe um código de rastreamento válido dos Correios.");

  let estoqueBaixado = pedido.estoqueBaixado;
  let situacaoPagamento = "pendente";
  let alteracoes = {
    produtos: dadosLoja.produtos,
    produtosRetirados: dadosLoja.produtosRetirados,
    notificacoes: [],
  };

  if (situacao === "cancelado") {
    situacaoPagamento = "cancelado";
    if (estoqueBaixado) alteracoes = alterarEstoque(dadosLoja, pedido.itens, 1);
    estoqueBaixado = false;
    if (pedido.situacao !== situacao)
      alteracoes.notificacoes.push(
        notificacaoPedido(
          pedido,
          "Pedido cancelado",
          "Cancelamento registrado.",
        ),
      );
  } else if (situacao !== "aguardando-pagamento") {
    situacaoPagamento = "aprovado";
    if (!estoqueBaixado)
      alteracoes = alterarEstoque(dadosLoja, pedido.itens, -1);
    estoqueBaixado = true;
    if (pedido.situacaoPagamento !== "aprovado") {
      alteracoes.notificacoes.unshift(
        notificacaoPedido(
          pedido,
          "Pagamento aprovado",
          "Pagamento confirmado na simulação.",
        ),
      );
    }
    if (situacao === "aguardando-envio" && pedido.situacao !== situacao) {
      alteracoes.notificacoes.unshift(
        notificacaoPedido(
          pedido,
          "Pedido aguardando envio",
          "Separe para postagem.",
        ),
      );
    }
  }

  const atualizado = {
    ...pedido,
    situacao,
    rastreamento: codigo,
    situacaoPagamento,
    estoqueBaixado,
  };
  return {
    resultado: atualizado,
    alteracoes: {
      produtos: alteracoes.produtos,
      produtosRetirados: alteracoes.produtosRetirados,
      notificacoes: [...alteracoes.notificacoes, ...dadosLoja.notificacoes],
      pedidos: dadosLoja.pedidos.map((item) =>
        item.id === pedido.id ? atualizado : item,
      ),
    },
  };
}

export function criarServicoPedidos(fonteDados, autenticacao) {
  return {
    async consultarMeu(id) {
      const pedido = buscarPedido(await this.listarMeus(), id);
      if (!pedido) throw new Error("Pedido não encontrado.");
      return pedido;
    },
    async listarMeus() {
      const sessao = await autenticacao.lerSessao();
      if (!sessao) throw new Error("Entre para consultar seus pedidos.");
      return (await fonteDados.carregar()).pedidos.filter(
        (pedido) => pedido.usuarioId === sessao.id,
      );
    },
    async registrarPedido(dados) {
      const sessao = await autenticacao.lerSessao();
      return fonteDados.executarTransacao((dadosLoja) =>
        registrarPedido(dadosLoja, {
          ...dados,
          usuarioId: sessao && sessao.id,
        }),
      );
    },
    atualizar(dados) {
      return fonteDados.executarTransacao((dadosLoja) => {
        autenticacao.exigirAdministrador();
        return atualizarPedido(dadosLoja, dados);
      });
    },
  };
}
