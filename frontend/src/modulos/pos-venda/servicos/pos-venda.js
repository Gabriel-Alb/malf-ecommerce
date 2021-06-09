export function criarServicoPosVenda(http) {
  const colecao = (administrativo) =>
    (administrativo ? '/administracao' : '') + '/pos-venda'
  const recurso = (id, administrativo) =>
    colecao(administrativo) + '/' + encodeURIComponent(id)
  const pedido = (id) => '/pedidos/' + encodeURIComponent(id) + '/pos-venda'
  const enviar = (caminho, chave, dados) =>
    http.solicitar(caminho, {
      metodo: 'POST',
      dados,
      cabecalhos: { 'Idempotency-Key': chave },
    })

  return {
    listar: ({ administrativo, parametros, sinal }) =>
      http.solicitar(colecao(administrativo), { parametros, sinal }),
    listarElegiveis: ({ sinal, ...parametros }) =>
      http.solicitar('/pos-venda/pedidos-elegiveis', { parametros, sinal }),
    elegibilidade: ({ id, sinal }) => http.solicitar(pedido(id), { sinal }),
    consultar: ({ id, administrativo, sinal }) =>
      http.solicitar(recurso(id, administrativo), { sinal }),
    solicitar: ({ id, chave, dados }) => enviar(pedido(id), chave, dados),
    movimentar: ({ id, chave, dados }) =>
      enviar(recurso(id, true) + '/movimentacoes', chave, dados),
    cancelar: ({ id, chave }) =>
      enviar(recurso(id) + '/cancelamento', chave),
    rastrear: ({ id, administrativo, etapa, sinal }) =>
      http.solicitar(recurso(id, administrativo) + '/rastreamento', {
        parametros: { etapa },
        sinal,
      }),
  }
}
