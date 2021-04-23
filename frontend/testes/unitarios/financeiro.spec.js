import { formatarCentavos } from '@/modulos/pagamentos/utilitarios/financeiro'
import { criarServicoAdministracao } from '@/modulos/administracao/servicos/administracao'

test('exibe centavos exatos, incluindo totais superiores à precisão de Number', () => {
  expect(formatarCentavos('900719925474099199').replace(/\s/g, ' ')).toBe('R$ 9.007.199.254.740.991,99')
  expect(formatarCentavos(0).replace(/\s/g, ' ')).toBe('R$ 0,00')
  expect(formatarCentavos(null)).toBe('Não informado')
})

test('envia os filtros financeiros e usa uma rota administrativa para solicitar a conferência', async () => {
  const resposta = { itens: [], total: 0, pagina: 1, porPagina: 20, resumo: { pendencias: 0 } }
  const http = { solicitar: jest.fn().mockResolvedValue(resposta) }
  const servico = criarServicoAdministracao(http)
  const parametros = { pagina: 1, porPagina: 20, pagamento: 'aprovado', inicio: '2026-12-01', fila: 'estorno' }
  expect(await servico.listar({ colecao: 'financeiro', ...parametros })).toBe(resposta)
  expect(http.solicitar).toHaveBeenCalledWith('/administracao/financeiro', { parametros, sinal: undefined })
  await servico.reconciliarPagamento('10')
  expect(http.solicitar).toHaveBeenCalledWith('/administracao/pedidos/10/pagamento/reconciliacao', { metodo: 'POST' })
})
