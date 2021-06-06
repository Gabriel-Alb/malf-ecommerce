import { criarServicoPosVenda } from '@/modulos/pos-venda/servicos/pos-venda'
import { montarSolicitacao, prepararTentativa, montarMovimentacao } from '@/modulos/pos-venda/utilitarios/pos-venda'
import { criarEstadoGlobal } from '@/nucleo/estado'

test('carrega pedidos elegíveis e registra solicitação com chave de idempotência', async () => {
  const solicitar = jest.fn().mockResolvedValue({ id: '1' })
  const servico = criarServicoPosVenda({ solicitar })
  const dados = {
    tipo: 'troca', motivo: 'defeito-aparente',
    itens: [{ itemPedidoId: '4', quantidade: 1, variacaoSubstituicaoId: '6' }],
  }
  await servico.listarElegiveis({ pagina: 2, porPagina: 20 })
  await servico.elegibilidade({ id: '3' })
  await expect(servico.solicitar({ id: '3', chave: 'registro', dados })).resolves.toEqual({ id: '1' })
  expect(solicitar.mock.calls).toEqual([
    ['/pos-venda/pedidos-elegiveis', { parametros: { pagina: 2, porPagina: 20 }, sinal: undefined }],
    ['/pedidos/3/pos-venda', { sinal: undefined }],
    ['/pedidos/3/pos-venda', { metodo: 'POST', dados, cabecalhos: { 'Idempotency-Key': 'registro' } }],
  ])
})

test('separa listagens, operações administrativas, cancelamento e rastreamento', async () => {
  const solicitar = jest.fn()
  const servico = criarServicoPosVenda({ solicitar })
  const parametros = { pagina: 2, busca: 'MALF-123', tipo: 'devolucao', inicio: '2021-02-06' }
  const dados = { situacao: 'reembolsada', reembolsoExternoId: '8472' }
  await servico.listar({ administrativo: true, parametros })
  await servico.consultar({ id: '17/4' })
  await servico.movimentar({ id: '2', chave: 'estorno', dados })
  await servico.cancelar({ id: '2', chave: 'cancelamento' })
  await servico.rastrear({ id: '2', etapa: 'substituicao' })
  await servico.rastrear({ id: '2', administrativo: true })
  expect(solicitar.mock.calls).toEqual([
    ['/administracao/pos-venda', { parametros, sinal: undefined }],
    ['/pos-venda/17%2F4', { sinal: undefined }],
    ['/administracao/pos-venda/2/movimentacoes', { metodo: 'POST', dados, cabecalhos: { 'Idempotency-Key': 'estorno' } }],
    ['/pos-venda/2/cancelamento', { metodo: 'POST', dados: undefined, cabecalhos: { 'Idempotency-Key': 'cancelamento' } }],
    ['/pos-venda/2/rastreamento', { parametros: { etapa: 'substituicao' }, sinal: undefined }],
    ['/administracao/pos-venda/2/rastreamento', { parametros: { etapa: undefined }, sinal: undefined }],
  ])
})

test('o modo demonstração mantém a loja acessível e informa a indisponibilidade do pós-venda', async () => {
  const requisitar = jest.fn()
  const store = criarEstadoGlobal({ ambiente: { simulacao: true }, armazenamento: null, requisitar })
  await expect(store.dispatch('posVenda/listar', {})).rejects.toThrow('modo demonstração')
  expect(requisitar).not.toHaveBeenCalled()
})

test('monta itens parciais e envia apenas dados aplicáveis ao motivo e ao tipo', () => {
  const valores = { tipo: 'devolucao', motivo: 'defeito-oculto', observacoes: ' Costura ', descobertoEm: '2021-02-06' }
  const itens = [
    { id: '1', quantidade: 2, variacaoSubstituicaoId: '3' },
    { id: '4', quantidade: 0 },
  ]
  expect(montarSolicitacao(valores, itens)).toEqual({
    tipo: 'devolucao', motivo: 'defeito-oculto', observacoes: 'Costura', descobertoEm: '2021-02-06',
    itens: [{ itemPedidoId: '1', quantidade: 2 }],
  })
  expect(montarSolicitacao({ ...valores, tipo: 'troca', motivo: 'troca-comercial' }, itens)).toEqual({
    tipo: 'troca', motivo: 'troca-comercial', observacoes: 'Costura',
    itens: [{ itemPedidoId: '1', quantidade: 2, variacaoSubstituicaoId: '3' }],
  })
})

test('preserva a chave na repetição e gera outra para operações diferentes', () => {
  const gerar = jest.fn().mockReturnValueOnce('chave-1').mockReturnValueOnce('chave-2')
  const primeira = prepararTentativa(null, '4', { situacao: 'aprovada' }, gerar)
  expect(prepararTentativa(primeira, '4', { situacao: 'aprovada' }, gerar)).toBe(primeira)
  expect(prepararTentativa(primeira, '4', { situacao: 'cancelada' }, gerar).chave).toBe('chave-2')
  expect(gerar).toHaveBeenCalledTimes(2)
})

test('limita a conferência ao encerramento da etapa e mantém o valor zero para descarte', () => {
  const solicitacao = { situacao: 'em-conferencia', itens: [{ id: '7' }, { id: '8' }] }
  const campos = { situacao: 'aguardando-reembolso', justificativa: ' Conferência concluída ', reembolsoExternoId: '8' }
  const conferencia = { '7': 0, '8': 2 }
  expect(montarMovimentacao(solicitacao, campos, conferencia)).toEqual({
    situacao: 'aguardando-reembolso', justificativa: 'Conferência concluída',
    conferencia: [{ itemId: '7', quantidadeRevenda: 0 }, { itemId: '8', quantidadeRevenda: 2 }],
  })
})
