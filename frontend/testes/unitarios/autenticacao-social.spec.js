import { criarServicoSessaoApi } from '@/modulos/autenticacao/servicos/sessao-api'
import { destinoAposEntrar } from '@/nucleo/roteador/protecao'

test('expõe apenas os provedores reconhecidos da API e reutiliza o início próprio', async () => {
  const http = {
    solicitar: jest.fn().mockResolvedValue({ provedores: ['apple', 'outro'] }),
    endereco: jest.fn((caminho) => '/api/v1' + caminho),
  }
  const sessao = criarServicoSessaoApi(http)
  await expect(sessao.provedoresSociais()).resolves.toEqual(['apple'])
  expect(sessao.iniciarSocial('apple')).toBe('/api/v1/autenticacao/apple/inicio')
  expect(() => sessao.iniciarSocial('outro')).toThrow('Provedor de acesso inválido')
})

test('confirma a senha pelo cliente protegido e valida a origem de autorização', async () => {
  const http = { solicitar: jest.fn()
    .mockResolvedValueOnce({ endereco: 'https://accounts.google.com/o/oauth2/v2/auth?state=teste' })
    .mockResolvedValueOnce({ endereco: 'https://indevido.example' }) }
  const sessao = criarServicoSessaoApi(http)
  const dados = { provedor: 'google', senha: 'senha-local' }
  await expect(sessao.vincularSocial(dados)).resolves.toContain('https://accounts.google.com/')
  expect(http.solicitar).toHaveBeenCalledWith('/autenticacao/google/vinculo', {
    metodo: 'POST', dados: { senha: 'senha-local' },
  })
  await expect(sessao.vincularSocial(dados)).rejects.toThrow('Endereço de autorização inválido')
})

test('retoma um pedido autorizado e recusa destinos externos ou administrativos para cliente', () => {
  const roteador = { resolve: jest.fn(() => ({ route: { name: 'meu-pedido' } })) }
  const sessao = { perfil: 'cliente' }
  expect(destinoAposEntrar(roteador, sessao, '/conta/pedidos/25')).toBe('/conta/pedidos/25')
  expect(destinoAposEntrar(roteador, sessao, '//indevido.example')).toEqual({ name: 'inicio' })
  expect(destinoAposEntrar(roteador, sessao, '/administracao')).toEqual({ name: 'inicio' })
})
