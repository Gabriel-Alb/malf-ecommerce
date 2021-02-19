import { ErroApi, erroDaResposta } from "./erro-api";

function aguardarComCancelamento(promessa, sinal) {
  return new Promise((resolver, rejeitar) => {
    const cancelar = () =>
      rejeitar(new ErroApi(0, "cancelada", "Solicitação cancelada."));
    if (sinal.aborted) return cancelar();
    sinal.addEventListener("abort", cancelar, { once: true });
    promessa
      .then(resolver, rejeitar)
      .finally(() => sinal.removeEventListener("abort", cancelar));
  });
}

export function criarClienteHttp({
  baseApi,
  tempoLimite,
  requisitar = (...argumentos) => fetch(...argumentos),
  aoCarregar = () => {},
  aoExpirar = () => {},
}) {
  let pendentes = 0;
  let desafioCsrf;
  let geracao = 0;

  function invalidarCsrf() {
    geracao += 1;
    desafioCsrf = null;
  }

  function endereco(caminho, parametros) {
    const consulta = new URLSearchParams();
    Object.entries(parametros || {}).forEach(([chave, valor]) => {
      if (valor !== undefined && valor !== null && valor !== "")
        consulta.set(chave, valor);
    });
    return (
      baseApi.replace(/\/+$/, "") +
      caminho +
      (consulta.toString() ? "?" + consulta : "")
    );
  }

  async function solicitar(
    caminho,
    {
      metodo = "GET",
      dados,
      parametros,
      sinal,
      ignorarExpiracao,
      cabecalhos,
    } = {},
  ) {
    const controle = new AbortController();
    const cancelar = () => controle.abort();
    const geracaoSolicitacao = geracao;
    let expirouPrazo = false;
    if (sinal) {
      if (sinal.aborted) cancelar();
      else sinal.addEventListener("abort", cancelar);
    }

    const prazo = setTimeout(() => {
      expirouPrazo = true;
      cancelar();
    }, tempoLimite);
    aoCarregar(++pendentes);

    try {
      if (controle.signal.aborted)
        throw new ErroApi(0, "cancelada", "Solicitação cancelada.");
      const cabecalhosFinais = { Accept: "application/json", ...cabecalhos };
      if (dados !== undefined)
        cabecalhosFinais["Content-Type"] = "application/json";
      if (metodo !== "GET" && metodo !== "HEAD") {
        if (!desafioCsrf) {
          desafioCsrf = solicitar("/autenticacao/csrf", {
            ignorarExpiracao: true,
          }).then(({ csrf }) => {
            if (typeof csrf !== "string" || !csrf)
              throw new ErroApi(
                0,
                "resposta-invalida",
                "Proteção da sessão indisponível.",
              );
            return csrf;
          });
          const desafioAtual = desafioCsrf;
          desafioAtual.catch(() => {
            if (desafioCsrf === desafioAtual) desafioCsrf = null;
          });
        }
        cabecalhosFinais["X-CSRF-Token"] = await aguardarComCancelamento(
          desafioCsrf,
          controle.signal,
        );
        if (geracaoSolicitacao !== geracao)
          throw new ErroApi(
            0,
            "sessao-alterada",
            "A sessão mudou. Tente novamente.",
          );
      }

      const resposta = await requisitar(endereco(caminho, parametros), {
        method: metodo,
        credentials: "include",
        redirect: "error",
        cache: "no-store",
        headers: cabecalhosFinais,
        body: dados === undefined ? undefined : JSON.stringify(dados),
        signal: controle.signal,
      });
      let conteudo;
      if (resposta.status !== 204) {
        try {
          conteudo = await resposta.json();
        } catch {
          if (controle.signal.aborted)
            throw new Error("Solicitação interrompida.");
          if (resposta.ok)
            throw new ErroApi(
              0,
              "resposta-invalida",
              "A API retornou uma resposta inválida.",
            );
        }
      }
      if (controle.signal.aborted) throw new Error("Solicitação interrompida.");
      if (!resposta.ok) {
        if (
          resposta.status === 401 &&
          !ignorarExpiracao &&
          geracaoSolicitacao === geracao
        ) {
          invalidarCsrf();
          aoExpirar();
        }
        if (
          resposta.status === 403 &&
          geracaoSolicitacao === geracao &&
          conteudo &&
          conteudo.erro &&
          conteudo.erro.codigo === "csrf-invalido"
        )
          desafioCsrf = null;
        throw erroDaResposta(resposta.status, conteudo);
      }
      return conteudo;
    } catch (erro) {
      if (expirouPrazo)
        throw new ErroApi(
          0,
          "tempo-limite",
          "A solicitação demorou demais. Tente novamente.",
        );
      if (controle.signal.aborted)
        throw new ErroApi(0, "cancelada", "Solicitação cancelada.");
      if (erro instanceof ErroApi) throw erro;
      throw new ErroApi(
        0,
        "conexao",
        "Não foi possível conectar à API. Verifique sua conexão.",
      );
    } finally {
      clearTimeout(prazo);
      if (sinal) sinal.removeEventListener("abort", cancelar);
      aoCarregar(--pendentes);
    }
  }

  return { solicitar, endereco, invalidarCsrf };
}
