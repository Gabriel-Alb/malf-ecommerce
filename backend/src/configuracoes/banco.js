const { Sequelize } = require("sequelize");
const { inteiro } = require("./ambiente");

function configuracaoBanco(ambiente, fonte = process.env) {
  const teste = ambiente === "teste";
  const prefixo = teste ? "BANCO_TESTE_" : "BANCO_";
  const database = fonte[prefixo + "NOME"] || (teste ? "" : "malf");
  const username = fonte[prefixo + "USUARIO"];
  if (!database || !username)
    throw new Error("Configure " + prefixo + "NOME e " + prefixo + "USUARIO.");
  if (
    teste &&
    (!/^[a-z0-9_]+_teste$/.test(database) ||
      database === (fonte.BANCO_NOME || "malf"))
  ) {
    throw new Error(
      "Use um banco exclusivo para testes com nome terminado em _teste.",
    );
  }
  return {
    dialect: "postgres",
    database,
    username,
    password: fonte[prefixo + "SENHA"] || "",
    host: fonte[prefixo + "HOST"] || "127.0.0.1",
    port: inteiro(fonte[prefixo + "PORTA"], 5432, prefixo + "PORTA", 1, 65535),
    logging: false,
    pool: { min: 0, max: 5, acquire: 7000, idle: 10000 },
    dialectOptions: { connectionTimeoutMillis: 5000 },
    seederStorage: "sequelize",
    migrationStorageTableName: "migracoes_aplicadas",
    seederStorageTableName: "sementes_aplicadas",
  };
}

function conectarBanco(ambiente, fonte) {
  return new Sequelize(configuracaoBanco(ambiente, fonte));
}

module.exports = { configuracaoBanco, conectarBanco };
