export function somenteDigitos(valor) {
  return valor.replace(/\D/g, "");
}

export function emailValido(valor) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
}
