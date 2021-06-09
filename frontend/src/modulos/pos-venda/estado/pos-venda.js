export function criarModuloPosVenda(servico) {
  const operacoes = [
    'listar', 'listarElegiveis', 'elegibilidade', 'consultar',
    'solicitar', 'movimentar', 'cancelar', 'rastrear',
  ]

  return {
    namespaced: true,
    actions: Object.fromEntries(operacoes.map((nome) => [
      nome,
      async (contexto, dados) => {
        if (!servico)
          throw new Error('Trocas e devoluções estão disponíveis apenas na loja integrada à API. Este é o modo demonstração.')
        return servico[nome](dados)
      },
    ])),
  }
}
