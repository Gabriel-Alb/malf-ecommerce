export function criarServicoNotificacoes(fonteDados, autenticacao) {
  function marcarComoLidas(id) {
    return fonteDados.executarTransacao((dadosLoja) => {
      autenticacao.exigirAdministrador();
      return {
        alteracoes: {
          notificacoes: dadosLoja.notificacoes.map((item) =>
            id === undefined || item.id === id ? { ...item, lida: true } : item,
          ),
        },
      };
    });
  }

  return {
    marcarComoLida: (id) => marcarComoLidas(id),
    marcarTodasComoLidas: () => marcarComoLidas(),
  };
}
