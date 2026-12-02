module.exports = {
  purge: ['./public/index.html', './src/**/*.{vue,js}'],
  // Preserva os estilos globais e o dimensionamento de .recipiente.
  corePlugins: {
    preflight: false,
    container: false,
  },
}
