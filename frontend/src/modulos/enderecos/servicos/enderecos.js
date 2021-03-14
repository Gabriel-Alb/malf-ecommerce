import { validarCep } from "@/modulos/frete/utilitarios/frete";
import { ENDERECOS_POR_CEP } from "@/dados-simulados/enderecos";
import {
  lerJson,
  gravarJson,
} from "@/compartilhado/servicos/armazenamento-local";

const CHAVE = "malf-demo-enderecos";

export function criarServicoEnderecos(http, autenticacao, armazenamento) {
  const memoria = new Map();
  async function obterConta() {
    const sessao = await autenticacao.lerSessao();
    if (!sessao) throw new Error("Entre para acessar seus endereços.");
    const chave = CHAVE + "-" + sessao.id;
    return {
      chave,
      lista: lerJson(armazenamento, chave) || memoria.get(chave) || [],
    };
  }

  function guardar(chave, lista) {
    gravarJson(armazenamento, chave, lista);
    memoria.set(chave, lista);
  }

  function rota(id) {
    return "/enderecos/" + encodeURIComponent(id);
  }

  async function alterarSimulado(id, operacao) {
    const { chave, lista } = await obterConta();
    const atual = lista.find((endereco) => String(endereco.id) === String(id));
    if (!atual) throw new Error("Endereço não encontrado.");
    const [resultado, alterada] = operacao(atual, lista);
    guardar(chave, alterada);
    return resultado;
  }

  return {
    async consultarCep(valor, sinal) {
      const cep = validarCep(valor);
      if (http) return http.solicitar("/enderecos/cep/" + cep, { sinal });
      const endereco = ENDERECOS_POR_CEP[cep];
      if (!endereco)
        throw new Error(
          "CEP indisponível na demonstração. Preencha o endereço manualmente.",
        );
      return { cep, ...endereco };
    },
    listar: async () =>
      http ? http.solicitar("/enderecos") : (await obterConta()).lista,
    async cadastrar(dados) {
      if (http) return http.solicitar("/enderecos", { metodo: "POST", dados });
      const { chave, lista } = await obterConta();
      const endereco = {
        ...dados,
        id: Math.max(0, ...lista.map(({ id }) => id)) + 1,
        principal: !lista.length,
      };
      guardar(chave, [...lista, endereco]);
      return endereco;
    },
    editar(id, dados) {
      if (http) return http.solicitar(rota(id), { metodo: "PATCH", dados });
      return alterarSimulado(id, (atual, lista) => {
        const editado = { ...atual, ...dados };
        return [
          editado,
          lista.map((item) => (item === atual ? editado : item)),
        ];
      });
    },
    remover(id) {
      if (http) return http.solicitar(rota(id), { metodo: "DELETE" });
      return alterarSimulado(id, (atual, lista) => {
        const restante = lista.filter((item) => item !== atual);
        if (atual.principal && restante.length)
          restante[0] = { ...restante[0], principal: true };
        return [null, restante];
      });
    },
    principal(id) {
      if (http)
        return http.solicitar(rota(id) + "/principal", { metodo: "PUT" });
      return alterarSimulado(id, (atual, lista) => {
        const principal = { ...atual, principal: true };
        return [
          principal,
          [
            principal,
            ...lista
              .filter((item) => item !== atual)
              .map((item) => ({ ...item, principal: false })),
          ],
        ];
      });
    },
  };
}
