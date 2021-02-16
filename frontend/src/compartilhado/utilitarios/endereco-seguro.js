export function enderecoImagemSeguro(valor) {
  if (typeof valor !== "string") return "";
  if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(valor))
    return valor;
  if (/^\/(?![/\\])[^\s\\]*$/.test(valor)) return valor;
  try {
    const url = new URL(valor);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

export function enderecoMercadoPagoSeguro(valor) {
  const endereco = enderecoPagamentoSeguro(valor);
  if (!endereco) return "";
  const { hostname, port, pathname, hash } = new URL(endereco);
  const confiavel =
    /^(?:www|sandbox)\.mercadopago\.com(?:\.br)?$/.test(hostname) &&
    !port &&
    !hash &&
    /^\/(?:mlb\/)?checkout\//.test(pathname);
  return confiavel ? endereco : "";
}

export function enderecoPagamentoSeguro(valor) {
  if (!valor) return "";
  try {
    const url = new URL(valor);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
