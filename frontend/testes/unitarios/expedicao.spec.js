import { criarServicoAdministracao } from '@/modulos/administracao/servicos/administracao'

test('consulta a fila de expedição com filtros e preserva o resumo e a paginação', async () => {
  const dados = {
    itens: [{ id: '10', situacao: 'aguardando-postagem' }],
    pagina: 2, porPagina: 20, total: 21,
    resumo: { 'aguardando-postagem': 21 },
  }
  const solicitar = jest.fn().mockResolvedValue(dados)
  const servico = criarServicoAdministracao({ solicitar })
  const parametros = { pagina: 2, porPagina: 20, modalidade: 'pac', ocorrencias: 'sim' }
  await expect(servico.listar({ colecao: 'expedicao', ...parametros })).resolves.toEqual(dados)
  expect(solicitar).toHaveBeenCalledWith('/administracao/expedicao', { parametros })
})

test('pede sincronização administrativa pelo pedido e devolve o detalhe atualizado', async () => {
  const pedido = { id: '10', expedicao: { situacao: 'entregue' } }
  const solicitar = jest.fn().mockResolvedValue(pedido)
  const servico = criarServicoAdministracao({ solicitar })
  await expect(servico.sincronizarRastreamento('10')).resolves.toEqual(pedido)
  expect(solicitar).toHaveBeenCalledWith('/administracao/pedidos/10/rastreamento', { metodo: 'POST' })
})
