const { CATEGORIA, paginacao } = require("../validacoes/produtos");
const validarCategoria = require("../validacoes/categorias");
const ErroAplicacao = require("../utilitarios/erros");

function inexistente() {
  return new ErroAplicacao(
    404,
    "recurso-inexistente",
    "Categoria não encontrada.",
  );
}

function criarControladorCategorias(banco) {
  const { Categoria, RegistroAuditoria } = banco.models;
  const ordem = [
    [banco.fn("minusculas_catalogo", banco.col("rotulo")), "ASC"],
    ["id", "ASC"],
  ];
  const registro = (usuarioId, acao, id, metadados, transaction) =>
    RegistroAuditoria.create(
      {
        usuarioId,
        acao,
        tipoRecurso: "categoria",
        recursoId: id,
        detalhes: metadados,
      },
      { transaction },
    );
  const serializar = ({ id, rotulo, ativo }) => ({ id, rotulo, ativo });

  async function salvar(requisicao, resposta, editar) {
    const anterior = editar ? requisicao.params.id : null;
    const dados = validarCategoria(requisicao.body, anterior);
    const categoria = await banco.transaction(async (transaction) => {
      if (editar) {
        if (!CATEGORIA.test(anterior) || anterior.length > 64)
          throw inexistente();
        const [alteradas, [salva]] = await Categoria.update(dados, {
          where: { id: anterior },
          returning: true,
          transaction,
        });
        if (!alteradas) throw inexistente();
        await registro(
          requisicao.usuario.id,
          "categoria-atualizada",
          salva.id,
          { idAnterior: anterior, ativo: salva.ativo },
          transaction,
        );
        return salva;
      }
      const salva = await Categoria.create(dados, { transaction });
      await registro(
        requisicao.usuario.id,
        "categoria-criada",
        salva.id,
        { ativo: salva.ativo },
        transaction,
      );
      return salva;
    });
    resposta.status(editar ? 200 : 201).json(serializar(categoria));
  }

  return {
    async publico(requisicao, resposta) {
      const itens = await Categoria.findAll({
        attributes: ["id", "rotulo"],
        where: { ativo: true },
        order: ordem,
      });
      resposta.json(itens);
    },
    async listar(requisicao, resposta) {
      const { pagina, porPagina } = paginacao(requisicao.query, 20);
      const { count, rows } = await Categoria.findAndCountAll({
        order: ordem,
        limit: porPagina,
        offset: (pagina - 1) * porPagina,
      });
      resposta.json({
        itens: rows.map(serializar),
        pagina,
        porPagina,
        total: count,
      });
    },
    async consultar(requisicao, resposta) {
      const { id } = requisicao.params;
      const categoria =
        id.length <= 64 && CATEGORIA.test(id) && (await Categoria.findByPk(id));
      if (!categoria) throw inexistente();
      resposta.json(serializar(categoria));
    },
    criar: (requisicao, resposta) => salvar(requisicao, resposta, false),
    editar: (requisicao, resposta) => salvar(requisicao, resposta, true),
    async remover(requisicao, resposta) {
      const { id } = requisicao.params;
      if (id.length > 64 || !CATEGORIA.test(id)) throw inexistente();
      await banco.transaction(async (transaction) => {
        const removidas = await Categoria.destroy({
          where: { id },
          transaction,
        });
        if (!removidas) throw inexistente();
        await registro(
          requisicao.usuario.id,
          "categoria-excluida",
          id,
          {},
          transaction,
        );
      });
      resposta.status(204).end();
    },
  };
}

module.exports = criarControladorCategorias;
