export function criarServicoSessaoApi(http) {
  function enviar(caminho, dados) {
    return http.solicitar('/autenticacao/' + caminho, {
      metodo: 'POST',
      dados,
      ignorarExpiracao: true,
    })
  }
  return {
    async lerSessao() {
      try {
        const { sessao } = await http.solicitar('/autenticacao/sessao', {
          ignorarExpiracao: true,
        })
        return sessao || null
      } catch (erro) {
        if (erro.estadoHttp === 401) {
          http.invalidarCsrf()
          return null
        }
        throw erro
      }
    },
    async entrar(credenciais) {
      const { sessao } = await enviar('entrar', credenciais)
      http.invalidarCsrf()
      return sessao
    },
    async sair() {
      try {
        await enviar('sair')
      } catch (erro) {
        if (erro.estadoHttp !== 401) throw erro
      }
      http.invalidarCsrf()
    },
    cadastrar: (dados) => enviar('cadastro', dados),
    recuperar: (dados) => enviar('recuperacao', dados),
    async redefinir(dados) {
      await enviar('redefinicao', dados)
      http.invalidarCsrf()
    },
    verificar: (dados) => enviar('verificacao', dados),
    reenviarVerificacao: () =>
      http.solicitar('/autenticacao/verificacao/reenviar', { metodo: 'POST' }),
    async provedoresSociais() {
      const { provedores } = await http.solicitar('/autenticacao/provedores', { ignorarExpiracao: true })
      return provedores.filter((provedor) => ['google', 'apple'].includes(provedor))
    },
    identidadesSociais() {
      return http.solicitar('/autenticacao/identidades')
    },
    async vincularSocial({ provedor, senha }) {
      const origens = { google: 'https://accounts.google.com', apple: 'https://appleid.apple.com' }
      if (!['google', 'apple'].includes(provedor)) throw new Error('Provedor de acesso inválido.')
      const { endereco } = await http.solicitar('/autenticacao/' + provedor + '/vinculo', {
        metodo: 'POST', dados: { senha },
      })
      if (new URL(endereco).origin !== origens[provedor]) throw new Error('Endereço de autorização inválido.')
      return endereco
    },
    iniciarSocial(provedor) {
      if (!['google', 'apple'].includes(provedor))
        throw new Error('Provedor de acesso inválido.')
      return http.endereco('/autenticacao/' + provedor + '/inicio')
    },
  }
}
