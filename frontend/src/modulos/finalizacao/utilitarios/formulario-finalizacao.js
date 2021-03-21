import { cepValido, mascararCep } from "@/modulos/frete/utilitarios/frete";
import {
  somenteDigitos,
  emailValido,
} from "@/compartilhado/utilitarios/validacao";

export const ESTADOS_BRASILEIROS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
  " ",
);
function mascararCpf(valor) {
  return somenteDigitos(valor)
    .slice(0, 11)
    .replace(/^(\d{3})(?=\d)/, "$1.")
    .replace(/^(\d{3}\.\d{3})(?=\d)/, "$1.")
    .replace(/^(\d{3}\.\d{3}\.\d{3})(?=\d)/, "$1-");
}

function mascararTelefone(valor) {
  const numero = somenteDigitos(valor).slice(0, 11);
  if (!numero) return "";
  if (numero.length <= 2) return "(" + numero;

  const fimPrefixo = numero.length === 11 ? 7 : 6;
  const sufixo = numero.slice(fimPrefixo);
  return (
    "(" +
    numero.slice(0, 2) +
    ") " +
    numero.slice(2, fimPrefixo) +
    (sufixo ? "-" + sufixo : "")
  );
}

function cpfValido(valor) {
  const numero = somenteDigitos(valor);
  if (!/^\d{11}$/.test(numero) || /^(\d)\1+$/.test(numero)) return false;

  return [9, 10].every((fim) => {
    const soma = Array.from(numero.slice(0, fim)).reduce(
      (total, digito, indice) => total + Number(digito) * (fim + 1 - indice),
      0,
    );
    return ((soma * 10) % 11) % 10 === Number(numero[fim]);
  });
}

export const SECOES_FINALIZACAO = [
  {
    id: "contato",
    titulo: "Contato",
    campos: [
      {
        id: "nome",
        rotulo: "Nome completo",
        validar: (valor) => /^\S+(?:\s+\S+)+$/.test(valor),
        erro: "Informe seu nome completo.",
      },
      {
        id: "email",
        rotulo: "E-mail",
        tipo: "email",
        validar: emailValido,
        erro: "Informe um e-mail válido.",
      },
      {
        id: "cpf",
        rotulo: "CPF",
        modoEntrada: "numeric",
        comprimentoMaximo: 14,
        mascara: mascararCpf,
        validar: cpfValido,
        erro: "Informe um CPF válido.",
      },
      {
        id: "telefone",
        rotulo: "Telefone",
        tipo: "tel",
        comprimentoMaximo: 15,
        mascara: mascararTelefone,
        validar: (valor) => /^\d{10,11}$/.test(somenteDigitos(valor)),
        erro: "Informe o telefone com DDD.",
      },
    ],
  },
  {
    id: "entrega",
    titulo: "Entrega",
    campos: [
      {
        id: "cep",
        rotulo: "CEP",
        modoEntrada: "numeric",
        comprimentoMaximo: 9,
        mascara: mascararCep,
        validar: (valor) => cepValido(somenteDigitos(valor)),
        erro: "Informe um CEP válido.",
      },
      { id: "rua", rotulo: "Endereço", larguraDupla: true },
      { id: "numero", rotulo: "Número" },
      { id: "complemento", rotulo: "Complemento (opcional)", opcional: true },
      { id: "bairro", rotulo: "Bairro" },
      { id: "cidade", rotulo: "Cidade" },
      { id: "estado", rotulo: "Estado" },
    ],
  },
  {
    id: "pagamento",
    titulo: "Pagamento",
    campos: [],
  },
];

export function valoresIniciaisFinalizacao(cep = "") {
  const valores = {};
  SECOES_FINALIZACAO.forEach(({ campos }) =>
    campos.forEach(({ id }) => {
      valores[id] = "";
    }),
  );
  valores.cep = mascararCep(cep);
  return valores;
}

export function validarFinalizacao(
  valores,
  modalidadeFrete,
  secoes = SECOES_FINALIZACAO,
) {
  const erros = {};
  secoes.forEach(({ id, campos }) => {
    campos.forEach((campo) => {
      const valor = String(valores[campo.id] || "").trim();
      if (
        !campo.opcional &&
        (!valor || (campo.validar && !campo.validar(valor)))
      ) {
        erros[campo.id] = campo.erro || "Preencha este campo.";
      }
    });
    if (id === "entrega" && !modalidadeFrete) {
      erros.modalidade = "Calcule o frete e selecione a modalidade de entrega.";
    }
  });
  return erros;
}
