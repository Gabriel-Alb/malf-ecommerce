import { validarCep } from "../utilitarios/frete";

function opcoesPorCep(cep) {
  if (cep === "99999999")
    throw new Error("Não encontramos opções de entrega para este CEP.");

  const zona = Math.floor(Number(cep[0]) / 2);
  return [
    { codigo: "pac", nome: "PAC", preco: 15.9 + zona * 4, dias: 5 + zona },
    { codigo: "sedex", nome: "SEDEX", preco: 24.9 + zona * 6, dias: 1 + zona },
  ];
}

export function opcoesFrete(valor) {
  return opcoesPorCep(validarCep(valor));
}

export async function cotarFrete(valor, sinal) {
  const cep = validarCep(valor);
  await new Promise((resolver, rejeitar) => {
    const cancelar = () => {
      clearTimeout(espera);
      rejeitar(new Error("Solicitação cancelada."));
    };
    const espera = setTimeout(() => {
      if (sinal) sinal.removeEventListener("abort", cancelar);
      resolver();
    }, 450);
    if (sinal && sinal.aborted) cancelar();
    else if (sinal) sinal.addEventListener("abort", cancelar, { once: true });
  });
  return opcoesPorCep(cep);
}
