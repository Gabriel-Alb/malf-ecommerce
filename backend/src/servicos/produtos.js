const { QueryTypes, Transaction } = require("sequelize");
const ErroAplicacao = require("../utilitarios/erros");
const {
  grade,
  identificador,
  invalidar,
  objeto,
  validarProduto,
  serializarLogistica,
} = require("../validacoes/produtos");
const { serializarEstoque, atualizarEstoque } = require("./estoque");

const VISAO_PUBLICA = "p.ativo AND p.publicado AND c.ativo";
const ORDENACAO = {
  padrao: "p.destaque DESC, p.id ASC",
  crescente: "p.preco_centavos ASC, p.id ASC",
  decrescente: "p.preco_centavos DESC, p.id ASC",
};
const ORDEM_RELACOES = [
  ["imagens", "posicao", "ASC"],
  ["variacoes", "id", "ASC"],
];

function produtoInexistente() {
  return new ErroAplicacao(
    404,
    "recurso-inexistente",
    "Produto não encontrado.",
  );
}

function validarId(valor) {
  const id = identificador(valor);
  if (!id) throw produtoInexistente();
  return id;
}

function serializar(produto, administrativo = false, vendidas = 0) {
  const [principal, ...outras] = produto.imagens;
  const grade = serializarEstoque(produto.variacoes, administrativo);
  return {
    id: String(produto.id),
    nome: produto.nome,
    sku: produto.sku,
    categoria: produto.categoriaId,
    cor: produto.cor || "",
    descricao: produto.descricao,
    caracteristicas: produto.caracteristicas,
    preco: produto.precoCentavos / 100,
    ...(produto.precoOriginalCentavos === null
      ? {}
      : { precoOriginal: produto.precoOriginalCentavos / 100 }),
    imagem: principal?.endereco || "",
    imagens: outras.map(({ endereco }) => endereco),
    textoAlternativoImagem: principal?.textoAlternativo || produto.nome,
    destaque: produto.destaque,
    ativo: produto.ativo,
    ...grade,
    disponivel:
      Object.values(grade.estoque).some((unidades) => unidades > 0) ||
      grade.variacoes.some((item) => item.ativo !== false && item.estoque > 0),
    ...(administrativo
      ? {
          publicado: produto.publicado,
          estoqueVersao: produto.estoqueVersao,
          rotuloCategoria: produto.categoria?.rotulo,
          unidadesVendidas: vendidas,
          logistica: serializarLogistica(produto),
        }
      : {}),
  };
}

function filtrosProdutos(filtros, administrativo) {
  const bind = {};
  const condicoes = ["p.excluido_em IS NULL"];
  function filtro(valor, chave, condicao) {
    if (valor !== undefined && valor !== "") {
      bind[chave] = valor;
      condicoes.push(condicao);
    }
  }

  filtro(filtros.categoria, "categoria", "p.categoria_id = $categoria");
  filtro(
    filtros.busca,
    "busca",
    administrativo
      ? "(strpos(minusculas_catalogo(p.nome), minusculas_catalogo($busca)) > 0 OR strpos(minusculas_catalogo(p.sku), minusculas_catalogo($busca)) > 0)"
      : "strpos(minusculas_catalogo(p.nome), minusculas_catalogo($busca)) > 0",
  );

  if (administrativo) {
    if (filtros.situacao)
      condicoes.push(filtros.situacao === "ativo" ? "p.ativo" : "NOT p.ativo");
    const saldo =
      "FROM variacoes_produtos v WHERE v.produto_id = p.id AND v.ativo AND v.retirada_em IS NULL";
    const disponivel =
      "EXISTS (SELECT 1 " + saldo + " AND v.estoque > v.reservado)";
    if (filtros.disponibilidade === "esgotado")
      condicoes.push("NOT " + disponivel);
    if (["baixo", "disponivel"].includes(filtros.disponibilidade))
      condicoes.push(disponivel);
    if (filtros.disponibilidade === "baixo")
      condicoes.push(
        "EXISTS (SELECT 1 " + saldo + " AND v.estoque - v.reservado <= 3)",
      );
  } else {
    condicoes.push(VISAO_PUBLICA);
    if (filtros.destaque !== undefined)
      condicoes.push(
        filtros.destaque === "true" ? "p.destaque" : "NOT p.destaque",
      );
    const grade = ["v.produto_id = p.id", "v.ativo", "v.retirada_em IS NULL"];
    if (filtros.tamanho) {
      bind.tamanho = filtros.tamanho;
      grade.push("v.tamanho = $tamanho");
    }
    if (filtros.cor) {
      bind.cor = filtros.cor;
      grade.push(
        "minusculas_catalogo(COALESCE(v.cor, p.cor)) = minusculas_catalogo($cor)",
      );
    }
    const linha =
      "SELECT 1 FROM variacoes_produtos v WHERE " + grade.join(" AND ");
    if (filtros.cor || filtros.tamanho)
      condicoes.push("EXISTS (" + linha + ")");
    if (filtros.disponivel !== undefined) {
      const expressao = "EXISTS (" + linha + " AND v.estoque > v.reservado)";
      condicoes.push(
        filtros.disponivel === "true" ? expressao : "NOT " + expressao,
      );
    }
  }
  return { bind, onde: condicoes.join(" AND ") };
}

function criarServicoProdutos(banco, imagens) {
  const { Produto, Categoria, RegistroAuditoria } = banco.models;

  async function vendas(ids, transacao) {
    if (!ids.length) return new Map();
    const linhas = await banco.query(
      `
      SELECT i.produto_id::text AS id, SUM(i.quantidade) AS unidades
      FROM itens_pedidos i JOIN pagamentos g ON g.pedido_id = i.pedido_id AND g.situacao = 'aprovado'
      WHERE i.produto_id = ANY($ids::bigint[]) GROUP BY i.produto_id
    `,
      { bind: { ids }, type: QueryTypes.SELECT, transaction: transacao },
    );
    return new Map(linhas.map(({ id, unidades }) => [id, Number(unidades)]));
  }

  async function buscar(id, administrativo, transacao) {
    const where = { id, excluidoEm: null };
    const include = ["imagens", "variacoes"];
    if (administrativo) include.push("categoria");
    else {
      Object.assign(where, { ativo: true, publicado: true });
      include.push({
        association: "categoria",
        required: true,
        where: { ativo: true },
      });
    }
    const produto = await Produto.findOne({
      where,
      include,
      order: ORDEM_RELACOES,
      transaction: transacao,
    });
    if (!produto) throw produtoInexistente();
    return produto;
  }

  async function consultar(valor, administrativo) {
    const id = validarId(valor);
    return banco.transaction(
      { isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
      async (transacao) => {
        const produto = await buscar(id, administrativo, transacao);
        const unidades =
          administrativo && (await vendas([id], transacao)).get(id);
        return serializar(produto, administrativo, unidades || 0);
      },
    );
  }

  async function listar(filtros, administrativo) {
    const { pagina, porPagina } = filtros;
    const { bind, onde } = filtrosProdutos(filtros, administrativo);
    const ordem = administrativo
      ? "minusculas_catalogo(p.nome), p.id"
      : ORDENACAO[filtros.ordem || "padrao"];
    const origem =
      " FROM produtos p JOIN categorias c ON c.id = p.categoria_id WHERE " +
      onde;
    return banco.transaction(
      { isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
      async (transacao) => {
        const opcoes = {
          bind,
          type: QueryTypes.SELECT,
          transaction: transacao,
        };
        const [contagem] = await banco.query(
          "SELECT COUNT(*) AS total" + origem,
          opcoes,
        );
        const selecionados = await banco.query(
          "SELECT p.id::text AS id" +
            origem +
            " ORDER BY " +
            ordem +
            " LIMIT $limite OFFSET $deslocamento",
          {
            ...opcoes,
            bind: {
              ...bind,
              limite: porPagina,
              deslocamento: (pagina - 1) * porPagina,
            },
          },
        );
        const ids = selecionados.map(({ id }) => id);
        if (!ids.length)
          return {
            itens: [],
            pagina,
            porPagina,
            total: Number(contagem.total),
          };
        const produtos = new Map(
          (
            await Produto.findAll({
              where: { id: ids },
              include: ["imagens", "variacoes"],
              order: ORDEM_RELACOES,
              transaction: transacao,
            })
          ).map((produto) => [String(produto.id), produto]),
        );
        const vendidas = administrativo && (await vendas(ids, transacao));
        return {
          itens: ids.map((id) =>
            serializar(
              produtos.get(id),
              administrativo,
              vendidas ? vendidas.get(id) : 0,
            ),
          ),
          pagina,
          porPagina,
          total: Number(contagem.total),
        };
      },
    );
  }

  async function bloquear(id, transacao) {
    const produto = await Produto.findOne({
      where: { id, excluidoEm: null },
      lock: transacao.LOCK.UPDATE,
      transaction: transacao,
    });
    if (!produto) throw produtoInexistente();
    return produto;
  }

  function auditar(usuarioId, acao, produto, metadados, transacao) {
    return RegistroAuditoria.create(
      {
        usuarioId,
        acao,
        tipoRecurso: "produto",
        recursoId: String(produto.id),
        detalhes: metadados,
      },
      { transaction: transacao },
    );
  }

  async function salvar(valor, dados, usuarioId) {
    const id = valor == null ? null : validarId(valor);
    const atributos = validarProduto(dados);
    const linhas = grade(dados);
    const fotos = await imagens.preparar(dados);
    const novos = [];
    const removidos = [];
    let salvo;
    try {
      salvo = await banco.transaction(async (transacao) => {
        const opcoes = { transaction: transacao };
        const categoria = await Categoria.findByPk(atributos.categoriaId, {
          ...opcoes,
          lock: transacao.LOCK.SHARE,
        });
        if (!categoria)
          invalidar("categoria", "Selecione uma categoria cadastrada.");
        const produto = id
          ? await bloquear(id, transacao)
          : await Produto.create(atributos, opcoes);
        if (!categoria.ativo && (!id || produto.categoriaId !== categoria.id)) {
          invalidar("categoria", "Selecione uma categoria ativa.");
        }
        const estoqueAlterado = await atualizarEstoque({
          banco,
          produto,
          grade: linhas,
          dados,
          transacao,
          novo: !id,
        });
        if (id) await produto.update(atributos, opcoes);
        await imagens.salvar(produto, fotos, transacao, novos, removidos);
        await auditar(
          usuarioId,
          id ? "produto-atualizado" : "produto-criado",
          produto,
          {
            categoria: produto.categoriaId,
            ativo: produto.ativo,
            publicado: produto.publicado,
            estoqueAlterado,
          },
          transacao,
        );
        const unidades = await vendas([produto.id], transacao);
        return serializar(
          await buscar(produto.id, true, transacao),
          true,
          unidades.get(produto.id),
        );
      });
    } catch (erro) {
      await Promise.all(novos.map(imagens.excluir));
      throw erro;
    }
    await imagens.limparRemovidos(removidos);
    return salvo;
  }

  async function remover(valor, usuarioId) {
    const id = validarId(valor);
    const removidos = await banco.transaction(async (transacao) => {
      const opcoes = { transaction: transacao };
      const produto = await bloquear(id, transacao);
      const where = { produtoId: id };
      const fotos = await banco.models.ImagemProduto.findAll({
        ...opcoes,
        where,
      });
      await produto.update(
        { ativo: false, publicado: false, excluidoEm: new Date() },
        opcoes,
      );
      await banco.models.ImagemProduto.destroy({ ...opcoes, where });
      await auditar(usuarioId, "produto-excluido", produto, {}, transacao);
      return fotos.map(({ endereco }) => endereco);
    });
    await imagens.limparRemovidos(removidos);
  }

  function respostaEstoque(produto) {
    const reservas = Object.fromEntries(
      produto.variacoes
        .filter((item) => !item.retiradaEm && item.cor === null)
        .map((item) => [item.tamanho, item.reservado]),
    );
    return {
      ...serializarEstoque(produto.variacoes, true),
      reservas,
      versao: produto.estoqueVersao,
    };
  }

  async function consultarEstoque(valor) {
    return respostaEstoque(await buscar(validarId(valor), true));
  }

  async function salvarEstoque(valor, dados, usuarioId) {
    const id = validarId(valor);
    objeto(dados, "estoque");
    const linhas = grade(dados, false);
    if (dados.versao === undefined)
      invalidar("estoque", "Informe a versão de estoque consultada.");
    return banco.transaction(async (transacao) => {
      const produto = await bloquear(id, transacao);
      const alterado = await atualizarEstoque({
        banco,
        produto,
        grade: linhas,
        dados,
        transacao,
      });
      if (alterado)
        await auditar(
          usuarioId,
          "estoque-atualizado",
          produto,
          { versaoAnterior: dados.versao },
          transacao,
        );
      return respostaEstoque(await buscar(id, true, transacao));
    });
  }

  return {
    consultar,
    listar,
    salvar,
    remover,
    consultarEstoque,
    salvarEstoque,
  };
}

module.exports = criarServicoProdutos;
