module.exports = {
  async up(interfaceBanco) {
    await interfaceBanco.sequelize.query(
      "INSERT INTO categorias (id, rotulo) VALUES ($camisetas, $rotulo) ON CONFLICT (id) DO NOTHING",
      { bind: { camisetas: "camisetas", rotulo: "Camisetas" } },
    );
  },
};
