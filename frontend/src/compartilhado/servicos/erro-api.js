const MENSAGENS = {
  400: "A solicitação é inválida.",
  401: "Entre novamente para continuar.",
  403: "Você não tem permissão para esta operação.",
  404: "O recurso solicitado não foi encontrado.",
  409: "Os dados mudaram. Confira as informações e tente novamente.",
  422: "Confira os dados informados.",
  429: "Muitas solicitações. Aguarde e tente novamente.",
  503: "Serviço temporariamente indisponível.",
};

const MENSAGENS_FRETE = {
  "cep-indisponivel":
    "Consulta de CEP indisponível. Preencha o endereço manualmente.",
  "frete-sem-configuracao":
    "O frete está indisponível enquanto a loja configura a expedição.",
  "logistica-incompleta":
    "Há produto sem peso e dimensões cadastrados para calcular o frete.",
  "correios-indisponiveis":
    "O serviço dos Correios está indisponível no momento.",
  "correios-timeout": "Os Correios demoraram a responder. Tente novamente.",
  "correios-resposta-invalida":
    "Os Correios retornaram uma resposta inválida. Tente novamente.",
};

export class ErroApi extends Error {
  constructor(estadoHttp, codigo, mensagem, campos = {}) {
    super(
      mensagem ||
        MENSAGENS[estadoHttp] ||
        "Não foi possível concluir a solicitação.",
    );
    this.name = "ErroApi";
    this.estadoHttp = estadoHttp;
    this.codigo = codigo;
    this.campos = campos;
  }
}

export function erroDaResposta(estadoHttp, dados) {
  const erro = (dados && dados.erro) || {};
  return new ErroApi(
    estadoHttp,
    erro.codigo,
    estadoHttp < 500
      ? erro.mensagem
      : Object.prototype.hasOwnProperty.call(MENSAGENS_FRETE, erro.codigo) &&
        MENSAGENS_FRETE[erro.codigo],
    erro.campos,
  );
}
