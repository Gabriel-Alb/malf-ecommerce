export function lerJson(armazenamento, chave) {
  try {
    return armazenamento ? JSON.parse(armazenamento.getItem(chave)) : null;
  } catch {
    return null;
  }
}

export function gravarJson(armazenamento, chave, valor) {
  if (!armazenamento) return;
  try {
    if (valor === null) armazenamento.removeItem(chave);
    else armazenamento.setItem(chave, JSON.stringify(valor));
  } catch (erro) {
    if (erro.name !== "SecurityError") {
      throw new Error(
        "O armazenamento local está cheio ou indisponível. Libere espaço e tente novamente.",
      );
    }
  }
}
