const https = require('https')

const DESTINO = 'https://api.sendgrid.com/v3/mail/send'
const FALHAS_ANTES_DO_ENVIO = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH'])

function esperaDoFornecedor(valor) {
  if (typeof valor !== 'string') return undefined
  const ms = /^\d+$/.test(valor) ? Number(valor) * 1000 : Date.parse(valor) - Date.now()
  return Number.isFinite(ms) && ms > 0 ? ms : undefined
}

function classificarResposta(status, headers) {
  if (status === 202) return { estado: 'aceito' }
  const codigo = 'http-' + status
  if (status === 429 || status === 503) {
    return { estado: 'temporario', codigo, esperaMs: esperaDoFornecedor(headers?.['retry-after']) }
  }
  if (status === 408 || (status >= 500 && status <= 599)) return { estado: 'incerto', codigo }
  if (status >= 400 && status <= 499) return { estado: 'falha', codigo }
  return { estado: 'incerto', codigo: 'resposta-inesperada' }
}

function criarTransportadorEmail({ modo, ambiente, chaveApi, remetente, responderPara, destinatariosTeste = [], timeout }) {
  if (modo !== 'sendgrid') return { modo }
  return {
    modo,
    enviar({ id, destinatario, assunto, texto, html }) {
      if (ambiente === 'homologacao' && !destinatariosTeste.includes(destinatario)) {
        return Promise.resolve({ estado: 'falha', codigo: 'destinatario-nao-autorizado' })
      }
      const corpo = JSON.stringify({
        personalizations: [{ to: [{ email: destinatario }], custom_args: { malf_email_id: id } }],
        from: { email: remetente, name: 'MALF' },
        reply_to: { email: responderPara },
        subject: assunto,
        content: [{ type: 'text/plain', value: texto }, { type: 'text/html', value: html }],
        tracking_settings: { click_tracking: { enable: false, enable_text: false }, open_tracking: { enable: false } },
      })
      return new Promise((resolver) => {
        const requisicao = https.request(DESTINO, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + chaveApi,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(corpo),
          },
        }, (resposta) => {
          concluir(classificarResposta(resposta.statusCode, resposta.headers))
          // O contrato depende do status. Não lemos conteúdo potencialmente sensível.
          resposta.on('error', () => {})
          requisicao.destroy()
        })

        function concluir(resultado) {
          clearTimeout(prazo)
          resolver(resultado)
        }

        const prazo = setTimeout(() => {
          concluir({ estado: 'incerto', codigo: 'timeout' })
          requisicao.destroy()
        }, timeout)
        requisicao.on('error', (erro) => {
          concluir(FALHAS_ANTES_DO_ENVIO.has(erro?.code)
            ? { estado: 'temporario', codigo: 'conexao-indisponivel' }
            : { estado: 'incerto', codigo: 'falha-de-rede' })
        })
        requisicao.end(corpo)
      })
    },
  }
}

module.exports = { criarTransportadorEmail }
