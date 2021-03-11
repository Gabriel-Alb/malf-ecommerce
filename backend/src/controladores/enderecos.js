const { Op } = require("sequelize");
const {
  validarCep,
  validarEndereco,
  validarEnderecoId,
  CAMPOS,
} = require("../validacoes/enderecos");
const ErroAplicacao = require("../utilitarios/erros");

const ordenar = [
  ["principal", "DESC"],
  ["id", "ASC"],
];

function serializar(endereco) {
  const campos = ["id", "cep", "principal", ...Object.keys(CAMPOS)];
  return Object.fromEntries(campos.map((campo) => [campo, endereco[campo]]));
}

function criarControladorEnderecos(banco, cep) {
  const { Usuario, Endereco } = banco.models;

  function alterar(requisicao, operacao) {
    return banco.transaction(async (transaction) => {
      const usuarioId = requisicao.usuario.id;
      const opcoes = { transaction };
      await Usuario.findByPk(usuarioId, {
        ...opcoes,
        attributes: ["id"],
        lock: transaction.LOCK.UPDATE,
      });
      const id =
        requisicao.params.id && validarEnderecoId(requisicao.params.id);
      const endereco = id
        ? await Endereco.findOne({ ...opcoes, where: { id, usuarioId } })
        : null;
      if (id && !endereco)
        throw new ErroAplicacao(
          404,
          "recurso-inexistente",
          "Endereço não encontrado.",
        );
      return operacao(endereco, usuarioId, opcoes);
    });
  }

  return {
    async listar(requisicao, resposta) {
      const lista = await Endereco.findAll({
        where: { usuarioId: requisicao.usuario.id },
        order: ordenar,
      });
      resposta.json(lista.map(serializar));
    },
    async cadastrar(requisicao, resposta) {
      const dados = validarEndereco(
        requisicao.body,
        false,
        requisicao.usuario.nome,
      );
      const endereco = await alterar(
        requisicao,
        async (_, usuarioId, opcoes) => {
          const principal = !(await Endereco.count({
            ...opcoes,
            where: { usuarioId, principal: true },
          }));
          return Endereco.create({ ...dados, usuarioId, principal }, opcoes);
        },
      );
      resposta.status(201).json(serializar(endereco));
    },
    async editar(requisicao, resposta) {
      const dados = validarEndereco(requisicao.body, true);
      const endereco = await alterar(requisicao, (atual, _, opcoes) => {
        if (
          Object.entries(dados).every(
            ([campo, valor]) => atual[campo] === valor,
          )
        )
          return atual;
        return atual.update({ ...dados, versao: atual.versao + 1 }, opcoes);
      });
      resposta.json(serializar(endereco));
    },
    async remover(requisicao, resposta) {
      await alterar(requisicao, async (endereco, usuarioId, opcoes) => {
        await endereco.destroy(opcoes);
        if (endereco.principal) {
          const sucessor = await Endereco.findOne({
            ...opcoes,
            where: { usuarioId },
            order: ordenar,
          });
          if (sucessor) await sucessor.update({ principal: true }, opcoes);
        }
      });
      resposta.status(204).end();
    },
    async principal(requisicao, resposta) {
      const endereco = await alterar(
        requisicao,
        async (atual, usuarioId, opcoes) => {
          await Endereco.update(
            { principal: false },
            {
              ...opcoes,
              where: { usuarioId, principal: true, id: { [Op.ne]: atual.id } },
            },
          );
          return atual.update({ principal: true }, opcoes);
        },
      );
      resposta.json(serializar(endereco));
    },
    async consultarCep(requisicao, resposta) {
      resposta.json(await cep.consultar(validarCep(requisicao.params.cep)));
    },
  };
}

module.exports = criarControladorEnderecos;
