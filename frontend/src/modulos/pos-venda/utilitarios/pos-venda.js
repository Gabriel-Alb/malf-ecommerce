export const TIPOS_POS_VENDA = {
  troca: 'Troca',
  devolucao: 'Devolução',
}

export const MOTIVOS_POS_VENDA = {
  arrependimento: 'Direito de arrependimento',
  'defeito-aparente': 'Defeito aparente',
  'defeito-oculto': 'Defeito percebido após o uso',
  'troca-comercial': 'Troca comercial',
}

export const SITUACOES_POS_VENDA = {
  solicitada: 'Solicitada',
  'em-analise': 'Em análise',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  'aguardando-postagem': 'Aguardando postagem',
  'em-transito': 'Em trânsito',
  recebida: 'Recebida',
  'em-conferencia': 'Em conferência',
  'aguardando-reembolso': 'Aguardando reembolso',
  reembolsada: 'Reembolso confirmado',
  'aguardando-envio-substituicao': 'Aguardando envio da substituição',
  'substituicao-enviada': 'Substituição enviada',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
}

export function rotuloSituacao(situacao) {
  return SITUACOES_POS_VENDA[situacao] || situacao
}

export function montarSolicitacao({ tipo, motivo, observacoes, descobertoEm }, itens) {
  return {
    tipo,
    motivo,
    observacoes: observacoes.trim(),
    ...(motivo === 'defeito-oculto' ? { descobertoEm } : {}),
    itens: itens.filter(({ quantidade }) => quantidade > 0).map((item) => {
      const { id, quantidade, variacaoSubstituicaoId } = item
      return {
        itemPedidoId: id,
        quantidade,
        ...(tipo === 'troca' && variacaoSubstituicaoId ? { variacaoSubstituicaoId } : {}),
      }
    }),
  }
}

export function gerarChavePosVenda() {
  const valores = window.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(valores, (valor) => valor.toString(16).padStart(2, '0')).join('')
}

export function prepararTentativa(anterior, id, dados, gerarChave = gerarChavePosVenda) {
  const assinatura = JSON.stringify([id, dados])
  if (anterior && anterior.assinatura === assinatura) return anterior
  return { assinatura, chave: gerarChave() }
}

export function solicitaConferencia(solicitacao, situacao) {
  return solicitacao.situacao === 'em-conferencia' &&
    ['aguardando-reembolso', 'aguardando-envio-substituicao', 'concluida'].includes(situacao)
}

export function montarMovimentacao(solicitacao, campos, revenda) {
  const { situacao } = campos
  const dados = { situacao }
  if (campos.justificativa) dados.justificativa = campos.justificativa.trim()
  if (situacao === 'aguardando-postagem') {
    dados.instrucoes = campos.instrucoes.trim()
    if (campos.codigoPostagem) dados.codigoPostagem = campos.codigoPostagem
  }
  if (['em-transito', 'recebida'].includes(situacao) && campos.codigoRastreamento)
    dados.codigoRastreamento = campos.codigoRastreamento.toUpperCase()
  if (situacao === 'substituicao-enviada')
    dados.codigoSubstituicao = campos.codigoSubstituicao.toUpperCase()
  if (situacao === 'reembolsada') dados.reembolsoExternoId = campos.reembolsoExternoId
  if (solicitaConferencia(solicitacao, situacao))
    dados.conferencia = solicitacao.itens.map(({ id }) => ({
      itemId: id,
      quantidadeRevenda: revenda[id],
    }))
  return dados
}
