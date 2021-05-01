function instanteCorreios(valor) {
  return new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(valor) ? valor : valor + "-03:00");
}

function eventosDesdePostagem(eventos, postadoEm) {
  if (!postadoEm) return eventos;
  const inicio = Math.floor(postadoEm / 1000) * 1000;
  return eventos.filter(({ ocorridoEm }) => instanteCorreios(ocorridoEm) >= inicio);
}

function classificarEvento(descricao) {
  const texto = descricao.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  if (/^(?:objeto )?(?:entregue|devolvido) ao remetente\b/.test(texto)) return "devolvido";
  if (/devolucao|devolvid|retorn.*remetente/.test(texto)) return "devolucao";
  if (/tentativa de entrega|entrega nao efetuada|objeto nao entregue|destinatario ausente/.test(texto))
    return "tentativa-entrega";
  if (/atras|fora do prazo/.test(texto)) return "atraso";
  if (/^(?:objeto )?entregue(?: ao destinatario)?[.!]?$/.test(texto) ||
      /^objeto entregue ao destinatario\b/.test(texto)) return "entregue";
  if (/^(?:objeto )?(?:em transito|em transferencia|encaminhado|saiu para entrega)\b/.test(texto))
    return "transito";
  if (/^(?:objeto )?postado\b/.test(texto)) return "postado";
  return "ocorrencia";
}

function normalizarEventos(eventos) {
  return eventos.map(({ ocorridoEm, tipo, status, descricao, localizacao }) => {
    const instante = instanteCorreios(ocorridoEm);
    return {
      chave: ["correios", instante.toISOString(), tipo, Number(status)].join(":"),
      origem: "correios",
      ocorridoEm: instante,
      tipo: classificarEvento(descricao),
      descricao,
      localizacao,
    };
  }).sort((a, b) => a.ocorridoEm - b.ocorridoEm || a.chave.localeCompare(b.chave));
}

module.exports = { classificarEvento, instanteCorreios, normalizarEventos, eventosDesdePostagem };
