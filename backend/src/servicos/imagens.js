const fs = require("fs").promises;
const caminho = require("path");
const { randomBytes } = require("crypto");
const { Op } = require("sequelize");
const sharp = require("sharp");
const ErroAplicacao = require("../utilitarios/erros");
const { invalidar, texto } = require("../validacoes/produtos");

const PREFIXO = "/api/v1/imagens-produtos/";
const ARQUIVO = /^[a-f0-9]{48}\.jpg$/;
const LIMITE_BYTES = 1024 * 1024;
const LIMITE_LADO = 2048;
const LIMITE_IMAGENS = 6;
const PROJETO = caminho.resolve(__dirname, "../../..");
const CHAVE_LIMPEZA = 1046500101;

function nomeGerenciado(endereco) {
  if (!endereco.startsWith(PREFIXO)) return null;
  const nome = endereco.slice(PREFIXO.length);
  return ARQUIVO.test(nome) ? nome : null;
}

function dentro(pai, filho) {
  const relativo = caminho.relative(pai, filho);
  return (
    relativo === "" ||
    (relativo !== ".." &&
      !relativo.startsWith(".." + caminho.sep) &&
      !caminho.isAbsolute(relativo))
  );
}

function conferirDiretorio(diretorio) {
  if (
    dentro(diretorio, PROJETO) ||
    ["frontend", "backend", ".git"].some((pasta) =>
      dentro(caminho.join(PROJETO, pasta), diretorio),
    )
  ) {
    throw new Error(
      "Use um diretório de imagens separado dos arquivos do projeto e da aplicação.",
    );
  }
}

async function decodificar(endereco) {
  const partes =
    /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      endereco,
    );
  if (!partes || partes[2].length > Math.ceil(LIMITE_BYTES / 3) * 4) {
    invalidar("imagens", "Envie imagens JPEG, PNG ou WebP de até 1 MiB cada.");
  }
  const [, formato, base64] = partes;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > LIMITE_BYTES || bytes.toString("base64") !== base64)
    invalidar("imagens", "Arquivo de imagem inválido.");
  const assinatura = {
    jpeg: bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])),
    png: bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    webp:
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP",
  };
  if (!assinatura[formato])
    invalidar(
      "imagens",
      "O conteúdo da imagem é incompatível com o formato informado.",
    );
  try {
    const imagem = sharp(bytes, {
      failOnError: true,
      limitInputPixels: LIMITE_LADO ** 2,
    });
    const { width, height, pages } = await imagem.metadata();
    if (
      !width ||
      !height ||
      width > LIMITE_LADO ||
      height > LIMITE_LADO ||
      pages > 1
    )
      throw new Error("Dimensões inválidas.");
    return await imagem
      .rotate()
      .flatten({ background: "#f5f5f5" })
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch {
    return invalidar(
      "imagens",
      "Use uma imagem estática íntegra de até 2048 × 2048 pixels.",
    );
  }
}

function validarReferencia(valor) {
  if (
    valor.length <= 2048 &&
    !/[\s\\]/.test(valor) &&
    Array.from(valor).every((c) => c >= " " && c !== "\x7f")
  ) {
    if (/^\/(?!\/)/.test(valor) && !/[%?#]|(?:^|\/)\.\.?(?:\/|$)/.test(valor))
      return valor;
    try {
      const url = new URL(valor);
      if (url.protocol === "https:" && !url.username && !url.password)
        return url.href;
    } catch {
      // O formulário recebe a mensagem de validação abaixo.
    }
  }
  return invalidar(
    "imagens",
    "Use um endereço HTTPS ou um caminho de imagem iniciado por uma barra.",
  );
}

function criarServicoImagens(banco, ambiente) {
  const { ImagemProduto, Produto } = banco.models;
  const configurado = caminho.resolve(
    ambiente.diretorioImagens ||
      caminho.join(PROJETO, "armazenamento-local", "imagens"),
  );
  conferirDiretorio(configurado);

  async function abrirDiretorio() {
    await fs.mkdir(configurado, { recursive: true, mode: 0o700 });
    const real = await fs.realpath(configurado);
    conferirDiretorio(real);
    return real;
  }

  function referenciaLocal(endereco) {
    if (
      ambiente.urlBackend &&
      endereco.startsWith(ambiente.urlBackend + PREFIXO)
    ) {
      return endereco.slice(ambiente.urlBackend.length);
    }
    return endereco;
  }

  async function preparar(dados) {
    const adicionais = dados.imagens === undefined ? [] : dados.imagens;
    if (
      !Array.isArray(adicionais) ||
      adicionais.length >= LIMITE_IMAGENS ||
      typeof dados.imagem !== "string" ||
      !dados.imagem
    ) {
      invalidar(
        "imagens",
        "Selecione uma imagem principal e até cinco imagens adicionais.",
      );
    }
    const alternativas = texto(
      dados.textoAlternativoImagem,
      "imagens",
      180,
      true,
    );
    const imagens = [];
    for (const valor of [dados.imagem, ...adicionais]) {
      if (typeof valor !== "string")
        invalidar("imagens", "Informe imagens válidas.");
      if (valor.startsWith("data:"))
        imagens.push({ bytes: await decodificar(valor) });
      else
        imagens.push({ endereco: referenciaLocal(validarReferencia(valor)) });
    }
    return { imagens, alternativas };
  }

  async function excluir(arquivo) {
    await fs.unlink(arquivo).catch((erro) => {
      if (erro.code !== "ENOENT")
        console.error(
          "Falha ao remover uma imagem do catálogo. A limpeza tentará novamente.",
        );
    });
  }

  async function salvar(produto, preparo, transacao, novos, removidos) {
    const anteriores = await ImagemProduto.findAll({
      where: { produtoId: produto.id },
      transaction: transacao,
    });
    const enderecos = new Set(anteriores.map((imagem) => imagem.endereco));
    const atributos = [];
    const diretorio = preparo.imagens.some(({ bytes }) => bytes)
      ? await abrirDiretorio()
      : null;
    if (diretorio) {
      await banco.query("SELECT pg_advisory_xact_lock_shared($1)", {
        bind: [CHAVE_LIMPEZA],
        transaction: transacao,
      });
    }
    for (const [posicao, imagem] of preparo.imagens.entries()) {
      let { endereco } = imagem;
      if (imagem.bytes) {
        const nome = randomBytes(24).toString("hex") + ".jpg";
        const arquivo = caminho.join(diretorio, nome);
        const destino = await fs.open(arquivo, "wx", 0o600);
        novos.push(arquivo);
        try {
          await destino.writeFile(imagem.bytes);
        } finally {
          await destino.close();
        }
        endereco = PREFIXO + nome;
      } else if (
        endereco.startsWith(PREFIXO) &&
        (!nomeGerenciado(endereco) || !enderecos.has(endereco))
      ) {
        invalidar("imagens", "Esta imagem não pertence ao produto.");
      }
      if (atributos.some((item) => item.endereco === endereco))
        invalidar("imagens", "Selecione imagens diferentes.");
      atributos.push({
        produtoId: produto.id,
        endereco,
        posicao,
        textoAlternativo:
          posicao === 0 ? preparo.alternativas || produto.nome : produto.nome,
      });
    }
    const opcoes = { transaction: transacao };
    if (
      anteriores.length === atributos.length &&
      atributos.every((item) =>
        anteriores.some(
          (anterior) =>
            anterior.endereco === item.endereco &&
            anterior.posicao === item.posicao &&
            anterior.textoAlternativo === item.textoAlternativo,
        ),
      )
    )
      return;
    await ImagemProduto.destroy({
      ...opcoes,
      where: { produtoId: produto.id },
    });
    await ImagemProduto.bulkCreate(atributos, opcoes);
    for (const { endereco } of anteriores) {
      if (
        nomeGerenciado(endereco) &&
        !atributos.some((item) => item.endereco === endereco)
      )
        removidos.push(endereco);
    }
  }

  async function limparRemovidos(enderecos) {
    if (!enderecos.length) return;
    try {
      const diretorio = await abrirDiretorio();
      for (const endereco of new Set(enderecos)) {
        const nome = nomeGerenciado(endereco);
        if (nome && !(await ImagemProduto.count({ where: { endereco } })))
          await excluir(caminho.join(diretorio, nome));
      }
    } catch {
      console.error(
        "Falha ao remover imagens desvinculadas. A limpeza tentará novamente.",
      );
    }
  }

  async function consultar(nome, administrador) {
    const naoEncontrado = () =>
      new ErroAplicacao(404, "recurso-inexistente", "Imagem não encontrada.");
    if (!ARQUIVO.test(nome)) throw naoEncontrado();
    const imagem = await ImagemProduto.findOne({
      where: { endereco: PREFIXO + nome },
      include: [
        {
          model: Produto,
          as: "produto",
          required: true,
          where: administrador
            ? { excluidoEm: null }
            : { excluidoEm: null, ativo: true, publicado: true },
          include: administrador
            ? []
            : [
                {
                  association: "categoria",
                  required: true,
                  where: { ativo: true },
                },
              ],
        },
      ],
    });
    if (!imagem) throw naoEncontrado();
    const arquivo = caminho.join(await abrirDiretorio(), nome);
    const dados = await fs.lstat(arquivo).catch((erro) => {
      if (erro.code !== "ENOENT") throw erro;
    });
    if (!dados?.isFile()) throw naoEncontrado();
    return arquivo;
  }

  async function limparOrfaos() {
    const diretorio = await abrirDiretorio();
    await banco.transaction(async (transacao) => {
      await banco.query("SELECT pg_advisory_xact_lock($1)", {
        bind: [CHAVE_LIMPEZA],
        transaction: transacao,
      });
      const vinculadas = await ImagemProduto.findAll({
        attributes: ["endereco"],
        where: { endereco: { [Op.startsWith]: PREFIXO } },
        transaction: transacao,
      });
      const manter = new Set(
        vinculadas.map(({ endereco }) => nomeGerenciado(endereco)),
      );
      const entradas = await fs.readdir(diretorio, { withFileTypes: true });
      for (const entrada of entradas) {
        if (
          entrada.isFile() &&
          ARQUIVO.test(entrada.name) &&
          !manter.has(entrada.name)
        ) {
          await excluir(caminho.join(diretorio, entrada.name));
        }
      }
    });
  }

  return {
    preparar,
    salvar,
    limparRemovidos,
    excluir,
    consultar,
    limparOrfaos,
  };
}

module.exports = { criarServicoImagens };
