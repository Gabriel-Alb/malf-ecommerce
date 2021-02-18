module.exports = {
  ...(process.env.MALF_PROXY_API ? { devServer: { proxy: { '/api': { target: process.env.MALF_PROXY_API } } } } : {}),
  chainWebpack(configuracao) {
    configuracao.plugins.delete('prefetch')
  },
}
