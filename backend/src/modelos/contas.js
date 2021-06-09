const { DataTypes: Tipos } = require("sequelize");

module.exports = (definir) => {
  definir(
    "Usuario",
    "usuarios",
    {
      id: {
        type: Tipos.BIGINT,
        allowNull: false,
        primaryKey: true,
        autoIncrement: true,
      },
      nome: { type: Tipos.STRING(100), allowNull: false },
      email: { type: Tipos.STRING(254), allowNull: false },
      senhaHash: { type: Tipos.STRING(60) },
      versaoSessao: { type: Tipos.INTEGER, allowNull: false, defaultValue: 0 },
      perfil: {
        type: Tipos.STRING(16),
        allowNull: false,
        defaultValue: "cliente",
      },
      emailVerificadoEm: { type: Tipos.DATE },
      ativo: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { defaultScope: { attributes: { exclude: ["senhaHash"] } } },
  );

  definir("IdentidadeSocial", "identidades_sociais", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    usuarioId: { type: Tipos.BIGINT, allowNull: false },
    provedor: { type: Tipos.STRING(10), allowNull: false },
    emissor: { type: Tipos.STRING(255), allowNull: false },
    sujeito: { type: Tipos.STRING(255), allowNull: false },
  });

  definir("TokenUsuario", "tokens_usuarios", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    usuarioId: { type: Tipos.BIGINT, allowNull: false },
    finalidade: { type: Tipos.STRING(25), allowNull: false },
    codigoHash: { type: Tipos.CHAR(64), allowNull: false },
    expiraEm: { type: Tipos.DATE, allowNull: false },
    usadoEm: { type: Tipos.DATE },
  });

  definir("Sessao", "sessoes", {
    id: { type: Tipos.STRING(128), allowNull: false, primaryKey: true },
    dados: { type: Tipos.JSONB },
    expiraEm: { type: Tipos.DATE, allowNull: false },
    revogadoEm: { type: Tipos.DATE },
  });

  definir("Endereco", "enderecos", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    usuarioId: { type: Tipos.BIGINT, allowNull: false },
    destinatario: { type: Tipos.STRING(100), allowNull: false },
    identificacao: { type: Tipos.STRING(60) },
    principal: { type: Tipos.BOOLEAN, allowNull: false, defaultValue: false },
    versao: { type: Tipos.INTEGER, allowNull: false, defaultValue: 0 },
    cep: { type: Tipos.CHAR(8), allowNull: false },
    rua: { type: Tipos.STRING(200), allowNull: false },
    numero: { type: Tipos.STRING(30), allowNull: false },
    complemento: { type: Tipos.STRING(100) },
    bairro: { type: Tipos.STRING(100), allowNull: false },
    cidade: { type: Tipos.STRING(100), allowNull: false },
    estado: { type: Tipos.CHAR(2), allowNull: false },
  });

  definir("TransacaoSocial", "transacoes_sociais", {
    id: {
      type: Tipos.BIGINT,
      allowNull: false,
      primaryKey: true,
      autoIncrement: true,
    },
    provedor: { type: Tipos.STRING(10), allowNull: false },
    estadoHash: { type: Tipos.CHAR(64), allowNull: false },
    navegadorHash: { type: Tipos.CHAR(64), allowNull: false },
    nonceHash: { type: Tipos.CHAR(64), allowNull: false },
    verificadorPkceCifrado: { type: Tipos.TEXT },
    contextoVinculo: { type: Tipos.JSONB },
    retornoHash: { type: Tipos.CHAR(64) },
    retornoCifrado: { type: Tipos.TEXT },
    expiraEm: { type: Tipos.DATE, allowNull: false },
    consumidoEm: { type: Tipos.DATE },
  });
};
