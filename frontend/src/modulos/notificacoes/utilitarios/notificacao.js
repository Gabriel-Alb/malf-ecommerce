export function criarNotificacao(
  tipoDestino,
  destinoId,
  titulo,
  mensagem,
  criadoEm = new Date().toISOString(),
) {
  return {
    id:
      Date.now().toString(36) +
      "-" +
      Math.random()
        .toString(36)
        .slice(2),
    tipoDestino,
    destinoId,
    titulo,
    mensagem,
    criadoEm,
    lida: false,
  };
}
