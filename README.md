# Loja MALF

## Instalação e execução

A base histórica usa **Node.js 14.15.4**, **npm 6.14.10**, **Vue CLI 4.5.11** e **Webpack 4.46.0**. Selecione o Node indicado em `frontend/.nvmrc` com o gerenciador de versões do seu ambiente. A configuração local do npm usa o mesmo Node para executar os scripts. A série Node 14 encerrou seu suporte e fica reservada à reprodução da base histórica. [Distribuição Node.js 14.15.4](https://nodejs.org/en/blog/release/v14.15.4) · [Ciclo de suporte do Node.js](https://nodejs.org/en/about/eol)

Na raiz do projeto, confira as versões antes de instalar o lockfile v1.

```sh
cd frontend
node --version
npm --version
npm ci
npm run dev
```

O desenvolvimento abre a loja no modo demonstrativo. As credenciais fictícias podem ser preenchidas pelos botões em **Contas demonstrativas**, na tela de entrada. Para usar uma instância da API no desenvolvimento, copie as chaves de `frontend/.env.example` para `frontend/.env.development.local`, use `VUE_APP_SIMULACAO=false` e ajuste a base. O build de produção usa a API por padrão. Para servir a demonstração em um build estático, configure explicitamente `VUE_APP_SIMULACAO=true` no ambiente de compilação.

## Verificações

Na pasta `frontend`, execute os comandos abaixo. `npm run preview` serve o build em `http://127.0.0.1:8081`.

```sh
npm run lint
npm test
npm run build
npm run preview
```

Para compilar a demonstração no PowerShell, execute `$env:VUE_APP_SIMULACAO = 'true'` antes de `npm run build`. A variável vale para o processo de compilação.

O corte histórico do registro npm é 6 de fevereiro de 2021, inclusive (UTC). O aviso de atualização do Browserslist é esperado com a base fixada nesse período. A lista de navegadores-alvo inclui Chrome e Edge 88+, Firefox 85+ e Safari 14+. Em Safari 14, as imagens usam JPEG responsivo e carregamento normal onde falta suporte ao adiamento nativo. O modo demonstrativo usa Web Locks quando disponível. A versão 14.0 do Safari também ignora o espaçamento `gap` em Flexbox, preservando o fluxo e os controles. [Safari 14.1](https://webkit.org/blog/11648/new-webkit-features-in-safari-14-1/) · [Safari 15.4](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/)

## Estrutura

`frontend/src/nucleo` reúne configuração de serviços, roteador e composição Vuex. `modulos` organiza telas, componentes, estado e serviços conforme o domínio. `compartilhado` contém o cliente HTTP, utilitários e componentes comuns. `dados-simulados` contém os dados da demonstração, acessados pelos serviços e pela configuração de estado. `recursos` preserva os estilos e as imagens da MALF.

As rotas principais usam `/entrar`, `/finalizar-compra`, `/conta` e `/administracao`. Os endereços anteriores continuam válidos. O armazenamento local da demonstração mantém compatibilidade com a versão 1. Nesse modo, a paginação limita a renderização, e a leitura continua usando o documento local único. O modo API consulta apenas a página ou o registro aberto. Veja os [contratos preliminares da API](backend/CONTRATOS-API.md) para requisitos de sessão, compra, administração e integrações.

## Back-end

A base Express e PostgreSQL é executada separadamente em `backend/`. Consulte as [instruções da API](backend/README.md) para configurar o banco e rodar migrações e testes, e o [diagrama de banco de dados](backend/documentacao/BANCO-DE-DADOS.md) para ver os relacionamentos. No modo integrado, a loja oferece [acesso social](backend/documentacao/AUTENTICACAO-SOCIAL.md) e [trocas e devoluções](backend/documentacao/POS-VENDA.md) na conta do cliente e no painel administrativo.
