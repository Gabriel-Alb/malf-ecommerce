module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.transaction((transacao) =>
      interfaceBanco.sequelize.query(
        `
      CREATE FUNCTION minusculas_catalogo(text) RETURNS text
      LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
        SELECT lower(translate(normalize($1), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝŸ',
          'áàâãäéèêëíìîïóòôõöúùûüçñýÿ'))
      $$;
      DROP INDEX categorias_rotulo_unico;
      CREATE UNIQUE INDEX categorias_rotulo_unico ON categorias (minusculas_catalogo(btrim(rotulo)));
    `,
        { transaction: transacao },
      ),
    );
  },

  async down(interfaceBanco) {
    await interfaceBanco.sequelize.transaction((transacao) =>
      interfaceBanco.sequelize.query(
        `
      DROP INDEX categorias_rotulo_unico;
      CREATE UNIQUE INDEX categorias_rotulo_unico ON categorias (lower(btrim(rotulo)));
      DROP FUNCTION minusculas_catalogo(text);
    `,
        { transaction: transacao },
      ),
    );
  },
};
