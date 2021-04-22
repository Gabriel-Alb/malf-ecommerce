const moeda = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

export function formatarCentavos(valor) {
  if (valor == null) return 'Não informado'
  const centavos = BigInt(valor)
  return moeda.formatToParts(centavos / BigInt(100))
    .map(({ type, value }) => type === 'fraction'
      ? String(centavos % BigInt(100)).padStart(2, '0') : value)
    .join('')
}
