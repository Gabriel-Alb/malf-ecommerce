const https = require("https");
const ErroAplicacao = require("../utilitarios/erros");
const { ESTADOS, CAMPOS, normalizarCep } = require("../validacoes/enderecos");

const LIMITE_RESPOSTA = 16 * 1024;

function consultarViaCep(cep, timeout) {
  return new Promise((resolver, rejeitar) => {
    const requisicao = https.get(
      "https://viacep.com.br/ws/" + cep + "/json/",
      { headers: { Accept: "application/json" } },
      (resposta) => {
        if (
          resposta.statusCode !== 200 ||
          !/^application\/json\b/i.test(
            resposta.headers["content-type"] || "",
          ) ||
          Number(resposta.headers["content-length"]) > LIMITE_RESPOSTA
        ) {
          resposta.destroy();
          requisicao.destroy(new Error("Resposta inválida."));
          return;
        }
        let tamanho = 0;
        const partes = [];
        resposta.on("data", (parte) => {
          tamanho += parte.length;
          if (tamanho > LIMITE_RESPOSTA)
            requisicao.destroy(new Error("Resposta excedeu o limite."));
          else partes.push(parte);
        });
        resposta.on("error", rejeitar);
        resposta.on("end", () => resolver(Buffer.concat(partes)));
      },
    );
    const limite = setTimeout(
      () => requisicao.destroy(new Error("Tempo de consulta excedido.")),
      timeout,
    );
    requisicao.on("error", rejeitar);
    requisicao.on("close", () => clearTimeout(limite));
  });
}

function criarServicoCep({ timeout = 3000, consultar = consultarViaCep } = {}) {
  return {
    async consultar(cep) {
      let dados;
      try {
        const corpo = await consultar(cep, timeout);
        if (Buffer.byteLength(corpo) > LIMITE_RESPOSTA) throw new Error();
        dados = JSON.parse(corpo);
        if (!dados || typeof dados !== "object" || Array.isArray(dados))
          throw new Error();
        if (dados.erro !== true && dados.erro !== "true") {
          const endereco = {
            cep,
            rua: dados.logradouro,
            bairro: dados.bairro,
            cidade: dados.localidade,
            estado: dados.uf,
          };
          if (
            normalizarCep(dados.cep) !== cep ||
            !ESTADOS.has(endereco.estado) ||
            !endereco.cidade
          )
            throw new Error();
          for (const campo of ["rua", "bairro", "cidade"]) {
            if (
              typeof endereco[campo] !== "string" ||
              endereco[campo].length > CAMPOS[campo] ||
              [...endereco[campo]].some(
                (caractere) => caractere.charCodeAt(0) < 32,
              )
            )
              throw new Error();
            endereco[campo] = endereco[campo].trim();
          }
          if (!endereco.cidade) throw new Error();
          return endereco;
        }
      } catch {
        throw new ErroAplicacao(
          503,
          "cep-indisponivel",
          "Consulta de CEP indisponível. Preencha o endereço manualmente.",
        );
      }
      throw new ErroAplicacao(
        404,
        "cep-inexistente",
        "CEP não encontrado. Confira os dígitos ou preencha o endereço manualmente.",
      );
    },
  };
}

module.exports = criarServicoCep;
