module.exports = {
  root: true,
  env: { node: true, es2020: true, jest: true },
  extends: "eslint:recommended",
  parserOptions: { ecmaVersion: 2020 },
  rules: { "no-console": ["error", { allow: ["error", "info"] }] },
};
