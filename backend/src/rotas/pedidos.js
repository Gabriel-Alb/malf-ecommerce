const { Router } = require('express')
const { executar } = require('../intermediarios/erros')

module.exports = (pedidos, checkout, limitar) => {
  const rotas = Router()
  rotas.get('/', executar(pedidos.listar(false)))
  rotas.post('/', limitar('checkout'), executar(checkout.confirmar))
  rotas.get('/:id', executar(pedidos.consultar(false)))
  rotas.post('/:id/cancelamento', limitar('pedidos'), executar(pedidos.cancelar))
  return rotas
}
