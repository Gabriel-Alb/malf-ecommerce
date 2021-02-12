const https = require("https");
const pacote = require("../package.json");
const trava = require("../package-lock.json");

const REGISTRO = "https://registry.npmjs.org";
const LIMITE = "2021-02-07T00:00:00.000Z";

function lerRegistro(nome) {
  return new Promise((resolver, rejeitar) => {
    const requisicao = https.get(
      REGISTRO + "/" + encodeURIComponent(nome),
      (resposta) => {
        if (resposta.statusCode !== 200) {
          resposta.resume();
          rejeitar(
            new Error(nome + " retornou HTTP " + resposta.statusCode + "."),
          );
          return;
        }
        let dados = "";
        resposta.setEncoding("utf8");
        resposta.on("data", (trecho) => {
          dados += trecho;
        });
        resposta.on("error", rejeitar);
        resposta.on("end", () => {
          try {
            resolver(JSON.parse(dados));
          } catch {
            rejeitar(new Error("Metadados inválidos para " + nome + "."));
          }
        });
      },
    );
    requisicao.setTimeout(15000, () =>
      requisicao.destroy(new Error("Tempo excedido para " + nome + ".")),
    );
    requisicao.on("error", rejeitar);
  });
}

function coletar(dependencias, pacotes) {
  for (const [nome, entrada] of Object.entries(dependencias || {})) {
    if (
      !entrada.resolved ||
      new URL(entrada.resolved).origin !== REGISTRO ||
      !entrada.integrity ||
      !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(entrada.version)
    ) {
      throw new Error(
        "Dependência não verificável em package-lock.json: " + nome + ".",
      );
    }
    if (!pacotes.has(nome)) pacotes.set(nome, new Map());
    const versoes = pacotes.get(nome);
    const anterior = versoes.get(entrada.version);
    if (
      anterior &&
      (anterior.integrity !== entrada.integrity ||
        anterior.resolved !== entrada.resolved)
    ) {
      throw new Error(
        "Artefatos divergentes para " + nome + "@" + entrada.version + ".",
      );
    }
    versoes.set(entrada.version, entrada);
    coletar(entrada.dependencies, pacotes);
  }
}

async function auditar() {
  if (trava.lockfileVersion !== 1)
    throw new Error("Use o lockfile v1 produzido pelo npm 6.");
  const diretas = { ...pacote.dependencies, ...pacote.devDependencies };
  for (const [nome, versao] of Object.entries(diretas)) {
    if (
      !trava.dependencies[nome] ||
      trava.dependencies[nome].version !== versao
    ) {
      throw new Error("Versão direta divergente para " + nome + ".");
    }
  }
  const pacotes = new Map();
  coletar(trava.dependencies, pacotes);
  const fila = [...pacotes];
  const publicacoes = new Map();
  async function verificarLote() {
    while (fila.length) {
      const [nome, versoes] = fila.shift();
      const metadados = await lerRegistro(nome);
      for (const [versao, entrada] of versoes) {
        const manifesto = metadados.versions?.[versao];
        const publicadaEm = metadados.time?.[versao];
        const artefato = manifesto?.dist;
        const integridade =
          artefato?.integrity ||
          (artefato?.shasum &&
            "sha1-" + Buffer.from(artefato.shasum, "hex").toString("base64"));
        if (
          !publicadaEm ||
          publicadaEm >= LIMITE ||
          integridade !== entrada.integrity ||
          artefato.tarball !== entrada.resolved
        ) {
          throw new Error(
            "Data ou artefato incompatível: " + nome + "@" + versao + ".",
          );
        }
        publicacoes.set(nome + "@" + versao, publicadaEm);
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, verificarLote));
  for (const [nome, versao] of Object.entries(diretas)) {
    console.info(
      nome + "@" + versao + " " + publicacoes.get(nome + "@" + versao),
    );
  }
  console.info(
    publicacoes.size +
      " versões distintas de " +
      pacotes.size +
      " pacotes verificadas.",
  );
}

auditar().catch((erro) => {
  console.error(erro.message);
  process.exitCode = 1;
});
