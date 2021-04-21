const { idValido } = require("../validacoes/fretes");
const {
  semDados,
  avisoLegado,
  avisoAssinado,
} = require("../validacoes/pagamentos");
const { RETORNOS } = require("../servicos/pagamentos");
const { idNumerico } = require("../servicos/mercado-pago");
const ErroAplicacao = require("../utilitarios/erros");
const { invalidar } = require("../validacoes/produtos");
const { validarFiltros } = require("../validacoes/pedidos");

module.exports = (pagamentos, ambiente) => {
  const pedido = (req) => idValido(req.params.id, "pedidoId");
  return {
    formas: (req, res) => res.json(pagamentos.formas()),
    async consultar(req, res) {
      res.json(await pagamentos.consultar(pedido(req), req.usuario.id));
    },
    async iniciar(req, res) {
      semDados(req.body);
      res.json(await pagamentos.iniciar(pedido(req), req.usuario.id));
    },
    async reconciliar(req, res) {
      semDados(req.body);
      res.json(await pagamentos.reconciliarPedido(pedido(req), req.usuario.id));
    },
    retorno(req, res) {
      const { resultado } = req.params;
      if (!Object.values(RETORNOS).includes(resultado))
        throw new ErroAplicacao(
          404,
          "recurso-inexistente",
          "Retorno inválido.",
        );
      res.set("Referrer-Policy", "no-referrer");
      res.redirect(
        303,
        ambiente.urlFrontend +
          "/#/conta/pedidos/" +
          pedido(req) +
          "?retorno=" +
          resultado,
      );
    },
    async notificar(req, res) {
      const config = ambiente.pagamento || {};
      const aviso =
        config.protocolo === "webhook"
          ? avisoAssinado(req, config.segredoWebhook)
          : avisoLegado(req.query);
      await pagamentos.notificar(aviso);
      res.sendStatus(200);
    },
    async listarFinanceiro(req, res) {
      const { inicio, fim, pagamento, pagina, porPagina, fila = "" } = req.query;
      if (!["", "conciliacao", "estorno"].includes(fila))
        invalidar("fila", "Selecione uma fila financeira válida.");
      const filtros = validarFiltros({ inicio, fim, pagamento, pagina, porPagina }, true);
      res.json(await pagamentos.listarFinanceiro({ ...filtros, fila }));
    },
    async reconciliarAdministrativamente(req, res) {
      semDados(req.body);
      res.json(await pagamentos.reconciliarAdministrativamente(pedido(req), req.usuario));
    },
    async solicitarEstorno(req, res) {
      const externo = idNumerico(req.body?.pagamentoExterno);
      if (
        !externo ||
        req.body?.confirmar !== true ||
        Object.keys(req.body).length !== 2
      ) {
        throw new ErroAplicacao(
          422,
          "dados-invalidos",
          "Confirme explicitamente o pagamento que será analisado para estorno.",
        );
      }
      res
        .status(202)
        .json(
          await pagamentos.solicitarEstorno(pedido(req), req.usuario, externo),
        );
    },
  };
};
