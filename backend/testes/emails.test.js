const { EventEmitter } = require('events')
const https = require('https')
const { lerAmbiente } = require('../src/configuracoes/ambiente')
const { criarTransportadorEmail } = require('../src/servicos/emails')
const { criarModeloEmail, TIPOS_EMAIL } = require('../src/servicos/modelos-email')

const ORIGEM = 'https://loja.example.test'
const CHAVE = 'SG.chave-ficticia'
const fonte = { SESSAO_SEGREDO: 'configuracao-exclusiva-para-testes-de-email',
  URL_FRONTEND: ORIGEM, EMAIL_MODO: 'sendgrid', EMAIL_API_CHAVE: CHAVE,
  EMAIL_FILA_CHAVE: 'ab'.repeat(32), EMAIL_REMETENTE: 'contato@example.test',
  EMAIL_RESPONDER_PARA: 'Suporte@example.test', EMAIL_AMBIENTE: 'producao' }
const mensagem = { destinatario: 'cliente@example.test', assunto: 'MALF', texto: 'Texto', html: '<p>Texto</p>', id: '42' }

test.each([
  [TIPOS_EMAIL.BOAS_VINDAS, '/entrar', 'Sua conta foi criada'],
  [TIPOS_EMAIL.VERIFICACAO, '/verificar-email?codigo=' + 'ab'.repeat(32), '24 horas'],
  [TIPOS_EMAIL.RECUPERACAO, '/redefinir-senha?codigo=' + 'ab'.repeat(32), '30 minutos'],
  [TIPOS_EMAIL.SENHA_ALTERADA, '/recuperar-senha', 'senha da sua conta MALF foi atualizada'],
  [TIPOS_EMAIL.PEDIDO, '/conta/pedidos/9', 'MALF-123'],
  [TIPOS_EMAIL.PAGAMENTO, '/conta/pedidos/9', 'pagamento foi confirmado'],
  [TIPOS_EMAIL.CANCELAMENTO, '/conta/pedidos/9', 'cancelamento do seu pedido foi confirmado'],
  [TIPOS_EMAIL.EXPEDICAO, '/conta/pedidos/9', 'pedido foi postado na transportadora'],
  [TIPOS_EMAIL.RASTREAMENTO, '/conta/pedidos/9', 'AB123456789BR'],
])('gera conteúdo e link de %s em HTML e texto', (tipo, rota, detalhe) => {
  const email = criarModeloEmail(ORIGEM, tipo, { ...mensagem, nome: 'Ana <img src=x>', id: '9',
    numero: 'MALF-123', totalCentavos: 12345, codigo: 'ab'.repeat(32), rastreamento: 'AB123456789BR' })
  expect(email).toMatchObject({ destinatario: mensagem.destinatario, assunto: expect.any(String) })
  expect(email.html).toContain('lang="pt-BR"')
  expect(email.html).toContain('Ana &lt;img src=x&gt;')
  expect(email.html).not.toMatch(/<(script|img|link)\b/i)
  expect(email.texto).toContain('Ana <img src=x>')
  expect(email.texto).toContain(ORIGEM + '/#' + rota)
  expect(email.html).toContain('href="' + ORIGEM + '/#' + rota + '"')
  expect(email.texto).toContain(detalhe)
  expect(email.html).toContain(detalhe)
})

test('mantém o destino do código no fragmento e exige ação explícita na página', () => {
  const codigo = 'ab'.repeat(32)
  const email = criarModeloEmail(ORIGEM, TIPOS_EMAIL.VERIFICACAO, { ...mensagem, nome: 'Ana', codigo })
  expect(email.html).toContain(ORIGEM + '/#/verificar-email?codigo=' + codigo)
  expect(email.texto).toContain('24 horas')
  expect(new URL(ORIGEM + '/#/verificar-email?codigo=' + codigo).search).toBe('')
})

test('separa demonstração, envio desabilitado e SendGrid', () => {
  expect(lerAmbiente(fonte).emails).toMatchObject({ modo: 'sendgrid', timeout: 5000 })
  const base = { SESSAO_SEGREDO: fonte.SESSAO_SEGREDO }
  expect(lerAmbiente(base).emails.modo).toBe('desabilitado')
  expect(lerAmbiente({ ...base, AMBIENTE: 'demonstracao' }).emails.modo).toBe('demonstracao')
  expect(() => lerAmbiente({ ...fonte, AMBIENTE: 'demonstracao' })).toThrow('EMAIL_MODO')
  expect(() => lerAmbiente({ ...fonte, AMBIENTE: 'teste' })).toThrow('EMAIL_MODO')
})

test.each([
  { EMAIL_MODO: 'desconhecido' }, { EMAIL_FILA_CHAVE: 'invalida' }, { EMAIL_API_CHAVE: 'SG. chave' },
  { EMAIL_REMETENTE: 'inválido' }, { EMAIL_RESPONDER_PARA: 'inválido' },
  { EMAIL_AMBIENTE: '' }, { EMAIL_AMBIENTE: 'invalido' },
  { EMAIL_DESTINATARIOS_TESTE: 'cliente@example.test' }, { EMAIL_TIMEOUT: '-1' }, { URL_FRONTEND: 'http://localhost:8080' },
])('rejeita configuração real inválida %j', (alteracao) => {
  expect(() => lerAmbiente({ ...fonte, ...alteracao })).toThrow()
})

afterEach(() => jest.restoreAllMocks())

function simularResposta(statusCode, headers = {}) {
  const requisicao = new EventEmitter()
  requisicao.end = jest.fn()
  requisicao.destroy = (erro) => requisicao.emit('error', erro)
  jest.spyOn(https, 'request').mockImplementation((url, opcoes, responder) => {
    if (statusCode) process.nextTick(() => responder({ statusCode, headers, on: jest.fn() }))
    return requisicao
  })
  return requisicao
}

test('envia MIME alternativo com rastreamento desativado e registra apenas aceite', async () => {
  const req = simularResposta(202)
  const transporte = criarTransportadorEmail(lerAmbiente(fonte).emails)
  await expect(transporte.enviar(mensagem)).resolves.toEqual({ estado: 'aceito' })
  expect(https.request.mock.calls[0][0]).toBe('https://api.sendgrid.com/v3/mail/send')
  expect(https.request.mock.calls[0][1].headers.Authorization).toBe('Bearer ' + CHAVE)
  expect(JSON.parse(req.end.mock.calls[0][0])).toMatchObject({
    personalizations: [{ to: [{ email: mensagem.destinatario }], custom_args: { malf_email_id: '42' } }],
    from: { email: 'contato@example.test', name: 'MALF' },
    reply_to: { email: 'suporte@example.test' },
    content: [{ type: 'text/plain', value: mensagem.texto }, { type: 'text/html', value: mensagem.html }],
    tracking_settings: { click_tracking: { enable: false, enable_text: false }, open_tracking: { enable: false } },
  })
})

test.each([
  [400, 'falha', 'http-400'], [401, 'falha', 'http-401'], [429, 'temporario', 'http-429'],
  [403, 'falha', 'http-403'], [408, 'incerto', 'http-408'], [500, 'incerto', 'http-500'],
  [503, 'temporario', 'http-503'], [502, 'incerto', 'http-502'], [504, 'incerto', 'http-504'], [200, 'incerto', 'resposta-inesperada'], [302, 'incerto', 'resposta-inesperada'],
])('classifica resposta %i sem retornar conteúdo do fornecedor', async (status, estado, codigo) => {
  simularResposta(status, { 'retry-after': '120' })
  const transporte = criarTransportadorEmail(lerAmbiente(fonte).emails)
  const resultado = await transporte.enviar(mensagem)
  expect(resultado).toMatchObject({ estado, codigo })
  if (status === 429 || status === 503) expect(resultado.esperaMs).toBe(120000)
})

test('encerra conexão após o prazo e marca a resposta como incerta', async () => {
  const req = simularResposta()
  const destruir = jest.spyOn(req, 'destroy')
  const transporte = criarTransportadorEmail(lerAmbiente({ ...fonte, EMAIL_TIMEOUT: '20' }).emails)
  await expect(transporte.enviar(mensagem)).resolves.toEqual({ estado: 'incerto', codigo: 'timeout' })
  expect(destruir).toHaveBeenCalledTimes(1)
})

const homologacao = { ...fonte, EMAIL_AMBIENTE: 'homologacao',
  EMAIL_DESTINATARIOS_TESTE: ' Cliente@example.test, outra@example.test, cliente@example.test ' }

test.each(['', 'cliente@example.test, inválido'])('recusa lista inválida na homologação: %j', (lista) => {
  expect(() => lerAmbiente({ ...homologacao, EMAIL_DESTINATARIOS_TESTE: lista })).toThrow('EMAIL_DESTINATARIOS_TESTE')
})

test('homologação só envia aos endereços explicitamente autorizados', async () => {
  const transporte = criarTransportadorEmail(lerAmbiente(homologacao).emails)
  const req = simularResposta(202)
  await expect(transporte.enviar({ ...mensagem, destinatario: 'externo@example.test' })).resolves.toEqual({
    estado: 'falha', codigo: 'destinatario-nao-autorizado',
  })
  expect(https.request).not.toHaveBeenCalled()
  await expect(transporte.enviar(mensagem)).resolves.toEqual({ estado: 'aceito' })
  expect(JSON.parse(req.end.mock.calls[0][0]).personalizations[0].to).toEqual([{ email: mensagem.destinatario }])
})

test('usa o remetente como endereço de resposta quando não há valor específico', () => {
  expect(lerAmbiente({ ...fonte, EMAIL_RESPONDER_PARA: '' }).emails.responderPara).toBe(fonte.EMAIL_REMETENTE)
})

test.each([
  ['EAI_AGAIN', 'temporario', 'conexao-indisponivel'], ['ECONNRESET', 'incerto', 'falha-de-rede'],
])('classifica perda de conexão %s sem expor a mensagem de erro', async (code, estado, codigo) => {
  const req = simularResposta()
  const transporte = criarTransportadorEmail(lerAmbiente(fonte).emails)
  const envio = transporte.enviar(mensagem)
  req.emit('error', Object.assign(new Error('detalhe privado'), { code }))
  await expect(envio).resolves.toEqual({ estado, codigo })
})
