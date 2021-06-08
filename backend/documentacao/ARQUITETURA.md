# Arquitetura da API MALF

A API usa um **monólito em camadas baseado em MVC com serviços**. O front-end Vue e a API Express rodam em processos independentes no mesmo repositório. Os contratos públicos da loja ficam em [CONTRATOS-API.md](../CONTRATOS-API.md).

| Componente | Responsabilidade |
|---|---|
| `servidor.js` | Validar configuração, verificar PostgreSQL, iniciar HTTP e encerrar conexões |
| `aplicacao.js` | Compor Express, Helmet, CORS, sessões, CSRF, rotas e erros, com criação reutilizável pelos testes |
| `configuracoes/` | Ler ambiente, configurar Sequelize e fornecer armazenamento de sessão PostgreSQL |
| `rotas/` | Declarar verbos, caminhos e intermediários de cada recurso |
| `controladores/` | Montar a resposta contratual e delegar transações e integrações |
| `modelos/` | Mapear tabelas e associações Sequelize |
| `intermediarios/` | Aplicar políticas HTTP e normalizar erros |
| `servicos/` | Implementar regras comerciais, operações transacionais e integrações usando os modelos diretamente |
| `banco/` | Aplicar versões do esquema e sementes independentes |

Os modelos estão agrupados por domínio em `contas.js`, `catalogo.js`, `checkout.js`, `pedidos.js` e `pos-venda.js`. `indice.js` declara as associações entre domínios. A implementação inicial agrupa entidades pequenas e mantém migrações SQL versionadas como descrição exata das restrições e dos índices PostgreSQL. O CLI só aplica essas migrações. A criação da aplicação recebe ambiente, banco e armazenamento de sessão. Os testes básicos podem fornecer somente um armazenamento em memória. Os testes de conta usam PostgreSQL e injetam um transporte de e-mail controlado.

## Rotas disponíveis

| Método e caminho | Resposta |
|---|---|
| `GET /api/saude` | `200 { "estado": "ok" }` |
| `GET /api/v1/autenticacao/sessao` | `200 { sessao }`, inclusive `null` para visitantes |
| `GET /api/v1/autenticacao/csrf` | `200 { csrf }` vinculado à sessão |
| `POST /api/v1/autenticacao/{cadastro,entrar,sair,recuperacao,redefinicao,verificacao,verificacao/reenviar}` | Cadastro, sessão e confirmação de posse do e-mail |
| `GET/PATCH /api/v1/usuarios/me`, `PATCH /api/v1/usuarios/me/senha` | Consulta, edição de nome e alteração de senha pelo titular |
| `GET /api/v1/administracao/painel` | Indicadores e amostras do banco para administradores |
| Início, retorno e vínculos de Google e Apple | OAuth 2.0/OIDC e sessão local, conforme os provedores habilitados |
| Pós-venda do cliente e da administração | Elegibilidade, solicitações, rastreio e movimentações sob autorização |

O front-end envia cookies com credenciais e usa os erros `{ erro: { codigo, mensagem, campos? } }`. A base comercial permanece `/api/v1`. A verificação de saúde é independente dessa versão e das sessões. Foram mantidos os verbos, caminhos e formatos existentes. A cotação do carrinho agora omite campos opcionais de produto e variação na ausência de valores, conforme o contrato.

## Dependências

Corte inclusivo de **6 de fevereiro de 2021 UTC**. O npm 6.14.10 gerou o lockfile v1 usando `before=2021-02-07T00:00:00.000Z` e validação estrita do runtime. A auditoria consulta o registro npm e compara data, URL e integridade de cada versão do lockfile. Foram verificadas **701 versões de 605 pacotes**, inclusive as dependências transitivas e opcionais registradas. O módulo opcional `fsevents` é específico de macOS. O binário N-API do bcrypt 5.0.0 foi carregado e testado no Windows.

| Direta | Versão | Publicação UTC | Finalidade |
|---|---:|---|---|
| Express | 4.17.1 | 2019-05-26 | HTTP e rotas REST |
| Sequelize | 6.5.0 | 2021-01-27 | ORM e transações |
| pg | 8.5.1 | 2020-11-13 | Driver PostgreSQL |
| pg-hstore | 2.3.3 | 2019-06-03 | Suporte do dialeto PostgreSQL no Sequelize |
| bcrypt | 5.0.0 | 2020-06-08 | Hash de senhas na etapa de autenticação |
| express-session | 1.17.1 | 2020-04-17 | Ciclo de sessão e cookies |
| Helmet | 4.4.1 | 2021-01-18 | Cabeçalhos HTTP de segurança |
| CORS | 2.8.5 | 2018-11-04 | Origens e preflight |
| dotenv | 8.2.0 | 2019-10-16 | Configuração local |
| Sequelize CLI | 6.2.0 | 2020-07-05 | Migrações e sementes |
| ESLint | 7.19.0 | 2021-01-31 | Análise estática |
| Jest | 26.6.3 | 2020-11-04 | Testes |
| Supertest | 6.1.3 | 2021-01-25 | Testes HTTP |

Os controles de OAuth 2.0 e OpenID Connect usam a biblioteca padrão do Node e a persistência PostgreSQL existente. O pós-venda usa as camadas MVC e os serviços de estoque, logística, financeiro e e-mails. [Registro npm](https://registry.npmjs.org/) · [Node.js 14.15.4](https://nodejs.org/en/blog/release/v14.15.4) · [PostgreSQL 13.1](https://www.postgresql.org/docs/release/13.1/)
