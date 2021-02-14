const FORMATADOR_MOEDA = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatarPreco(preco) {
  return FORMATADOR_MOEDA.format(preco);
}

const OPCOES_DATA = {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
};
const FORMATADOR_DATA = new Intl.DateTimeFormat("pt-BR", OPCOES_DATA);
const FORMATADOR_DATA_HORA = new Intl.DateTimeFormat("pt-BR", {
  ...OPCOES_DATA,
  hour: "2-digit",
  minute: "2-digit",
});

export function formatarDataAdministrativa(valor, incluirHora = false) {
  return (incluirHora ? FORMATADOR_DATA_HORA : FORMATADOR_DATA).format(
    new Date(valor),
  );
}
