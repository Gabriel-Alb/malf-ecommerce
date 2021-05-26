# Segurança da API MALF

## Revisão de 3 de dezembro de 2026

- A emissão de novos desafios CSRF usa o contador compartilhado no PostgreSQL, com até 240 tentativas por IP em 15 minutos. Sessões com desafio ativo reutilizam seu token. A API responde `503` nas rotas que dependem da sessão se o armazenamento estiver desconectado.
- O Mercado Pago precisa retornar estados e modalidades com os tipos esperados. A expedição e a consulta do titular descartam eventos dos Correios anteriores à postagem, quando registrada. A correção atua na consulta ao provedor e no processamento de novos eventos. Estados e movimentações já gravados exigem revisão operacional caso haja divergência.

O endpoint oficial de avisos do npm consultou os dois lockfiles usando apenas nomes e versões de pacotes públicos. A coluna de execução indica avisos que alcançam pelo menos uma versão na árvore de produção. [Registro oficial npm](https://registry.npmjs.org/-/npm/v1/security/advisories/bulk)

| Projeto | Críticos | Altos | Moderados | Baixos | Total | Em execução |
|---|---:|---:|---:|---:|---:|---:|
| Back-end | 14 | 81 | 34 | 11 | 140 | 93 |
| Front-end | 21 | 103 | 74 | 27 | 225 | 1 |

- **HTTP e SQL.** Express 4.17.1, `body-parser` 1.19.0 e Sequelize 6.5.0 continuam expostos como dependências de execução. A API usa parsing de query simples, aceita apenas JSON nos parsers de corpo e vincula valores nas consultas SQL revisadas. Destinos de redirecionamento derivam de configuração validada. [Express](https://github.com/expressjs/express/security/advisories) · [body-parser](https://github.com/expressjs/body-parser/security/advisories/GHSA-qwcr-r2fm-qrc7) · [Sequelize](https://github.com/sequelize/sequelize/security/advisories)
- **Imagens e frontend.** Sharp 0.27.0 processa imagens fornecidas por administradores e continua sujeito a falhas nas bibliotecas nativas. O aviso de execução de Vue 2.6.12 afeta a compilação de templates. A aplicação usa templates estáticos pré-compilados. As ferramentas de compilação e testes também têm avisos próprios e devem operar em ambiente isolado. [Sharp](https://github.com/advisories/GHSA-54xq-cgqr-rpm3) · [Vue](https://github.com/advisories/GHSA-5j4c-8p2g-v4jx)
- **Operação histórica.** Os avisos foram mantidos para preservar as versões de 2021. Antes de expor a loja publicamente, reavalie os avisos em versões suportadas, os limites na camada de entrada e a homologação dos provedores. O IPN histórico é restrito ao ambiente de testes ou sandbox e depende da conferência posterior com o Mercado Pago. [Suporte do Node.js](https://nodejs.org/en/about/eol) · [Suporte do PostgreSQL](https://www.postgresql.org/support/versioning/) · [Integrações](INTEGRACOES.md)

## Controles ativos

- O cadastro normaliza o e-mail, valida o comprimento da senha em bytes e salva hash bcrypt com custo 12. A constraint de unicidade do PostgreSQL decide cadastros concorrentes. O cadastro atribui exclusivamente o perfil `cliente`. Cadastro duplicado e solicitação de recuperação têm respostas públicas uniformes. Login usa uma mensagem comum para credenciais incorretas, conta inexistente e conta inativa.
- A aplicação regenera e persiste a sessão antes de responder ao login. O cookie é `HttpOnly`, `SameSite=Lax` e `Secure` quando `URL_BACKEND` usa HTTPS. A expiração ocorre por inatividade, com oito horas por padrão. O logout apaga os dados da sessão e mantém o identificador revogado até a limpeza para impedir regravação concorrente.
- Operações privadas consultam a versão, o estado e o perfil atuais da conta. Um gatilho revoga sessões na mesma transação de uma alteração de senha, perfil, status ou e-mail. O usuário autenticado é o único titular consultado por `/usuarios/me`. A administração exige sessão ativa e perfil atual de administrador.
- O desafio CSRF tem 32 bytes aleatórios, é vinculado à sessão e depende de uma origem autorizada. CORS admite credenciais apenas nas origens explícitas. O proxy opcional confia somente no primeiro salto em endereços de loopback explícitos. Configure o proxy de TLS para sobrescrever os cabeçalhos de encaminhamento. A API opera em loopback por padrão.
- Os limites usam contadores atômicos no PostgreSQL, com janela de 15 minutos e resposta `429` com `Retry-After`. Para login, são 40 tentativas por IP e 6 por e-mail normalizado. Cadastro, recuperação, verificação e alteração de senha têm limites próprios. As chaves de contagem são HMACs e a limpeza remove sessões e contadores expirados.
- Tokens de recuperação e verificação são aleatórios e de finalidade específica. A tabela de validação conserva somente o SHA-256. A fila guarda o código em conteúdo cifrado com AES-256-GCM até a finalização do envio. O link usa o fragmento da origem configurada, e a abertura da página só preenche o formulário. Os prazos são 30 minutos e 24 horas, respectivamente. Emissão, consumo e atualização da conta são transacionais. Reenvios invalidam códigos anteriores. Redefinir ou alterar a senha revoga as sessões e invalida códigos de recuperação anteriores.
- As consultas SQL usam valores vinculados ou cláusulas estruturadas do ORM. As consultas do perfil usam somente campos públicos na resposta. O parser de query é simples. A API limita JSON a 100 KiB. O cadastro e a edição de produtos têm limite de 9 MiB, aplicado depois da autorização administrativa e do CSRF. A API recusa corpos compactados e devolve erros sem o corpo recebido, SQL, pilha, credenciais, hash ou dados internos de sessão. Respostas autenticadas e desafios usam `Cache-Control: no-store`.
- Google e Apple usam desafios de uso único vinculados à sessão, verificação de assinatura e claims, troca de código no servidor e estabelecimento de nova sessão. O callback Apple isola o POST externo e exige a sessão na conclusão. Vínculo exige CSRF, senha local e autorização no provedor. [Autenticação social](AUTENTICACAO-SOCIAL.md)

## Catálogo e upload local

- Listagens públicas projetam o contrato do catálogo e omitem SKUs de variações, reservas, versão de estoque e indicadores comerciais. Rotas administrativas conferem sessão e perfil na API. As escritas selecionam campos permitidos e registram ator, recurso e ação na mesma transação.
- A aplicação confere assinatura, base64, dimensão e limite de bytes e decodifica os pixels dos uploads antes de gravar JPEG sem os metadados da imagem de entrada. Nomes são sorteados, o diretório fica separado do código e arquivos só são servidos mediante vínculo no banco. A limpeza usa um bloqueio transacional do PostgreSQL para não disputar com uploads em andamento.

## Checkout e pedidos

- Revisão, confirmação, histórico, cancelamento e rastreamento exigem sessão. A API restringe o recurso pela conta e retorna `404` para recursos alheios. As operações da administração dependem do perfil atual. As escritas exigem origem e CSRF válidos, e revisão, confirmação, cancelamento, edição e rastreamento têm limites por IP e conta.
- A API aceita somente a revisão e a chave na confirmação. A chave e o conteúdo canônico são guardados em hash. O histórico do titular omite e-mail, dados do provedor e dados de outras contas. A auditoria de cancelamento, expiração e expedição mantém o identificador do pedido e os estados anterior e atual, com o ator quando aplicável.
- Execute a aplicação e os testes em ambiente local isolado. Use um banco exclusivo terminado em `_teste`, um diretório separado para imagens e as fixtures de provedor somente em testes.

## Auditoria do catálogo em 30 de novembro de 2026

O endpoint oficial `advisories/bulk` recebeu apenas os nomes e versões dos pacotes dos dois lockfiles. São avisos distintos por pacote. A coluna Em execução indica ao menos uma versão afetada na árvore de produção. [Registro oficial npm](https://registry.npmjs.org/-/npm/v1/security/advisories/bulk)

| Projeto | Críticos | Altos | Moderados | Baixos | Total | Em execução |
|---|---:|---:|---:|---:|---:|---:|
| Back-end | 12 | 70 | 34 | 11 | 127 | 83 |
| Front-end | 18 | 94 | 73 | 26 | 211 | 1 |

O histórico foi preservado. A verificação do back-end confirmou data e integridade de 729 versões de 628 pacotes. O Sharp 0.27.0 foi publicado em 22 de dezembro de 2020 e é usado para decodificar JPEG, PNG e WebP. A auditoria identificou cinco avisos no pacote, incluindo avisos nas bibliotecas nativas de imagem. O conjunto histórico de Node.js, bibliotecas HTTP, ORM, decodificador e ferramentas de build permanece restrito a execução local isolada. A proteção de upload reduz a exposição e a validação de formato não elimina os riscos das bibliotecas nativas. [Publicação do Sharp](https://github.com/lovell/sharp/releases/tag/v0.27.0) · [Aviso sobre libwebp](https://github.com/advisories/GHSA-54xq-cgqr-rpm3) · [Avisos sobre libvips](https://github.com/advisories/GHSA-f88m-g3jw-g9cj)

O carrinho visitante usa um HMAC derivado da sessão persistida. O login carrega o vínculo na nova sessão gerada pelo servidor e a sincronização encerra o carrinho visitante enquanto grava as linhas da conta na mesma transação. Escritas exigem origem e CSRF, validam que a sessão segue ativa e usam limitação por IP e, quando autenticadas, por conta. O navegador sinaliza mudanças de sessão entre abas com um marcador temporal. Itens, valores e identificadores da conta ficam nos dados da API em memória no modo integrado.

## Referência anterior dos 116 avisos históricos do back-end

O retrato de 30 de novembro de 2026 avaliou 701 versões de 605 pacotes do lockfile do back-end. Os 116 registros envolvem 47 pacotes. Um aviso entra na coluna de execução quando pelo menos uma versão afetada está na árvore de produção. A árvore de desenvolvimento exclusiva contém os demais avisos. A presença na árvore de produção, sozinha, não demonstra que a aplicação percorre o código afetado. [Registro de avisos npm](https://registry.npmjs.org/-/npm/v1/security/advisories/bulk)

| Escopo | Críticos | Altos | Moderados | Baixos | Total |
|---|---:|---:|---:|---:|---:|
| Execução | 8 | 38 | 17 | 9 | 72 |
| Desenvolvimento exclusivo | 4 | 23 | 15 | 2 | 44 |
| Total | 12 | 61 | 32 | 11 | 116 |

Na tabela por pacote, a ordem das contagens é **críticos/altos/moderados/baixos**.

| Pacote | Execução | Desenvolvimento exclusivo | Superfície a revisar |
|---|---:|---:|---|
| `@babel/core` | 0/0/0/0 | 0/0/0/1 | Desenvolvimento e CI |
| `@babel/helpers` | 0/0/0/0 | 0/0/1/0 | Desenvolvimento e CI |
| `@babel/traverse` | 0/0/0/0 | 1/0/0/0 | Desenvolvimento e CI |
| `ajv` | 0/0/0/0 | 0/0/2/0 | Desenvolvimento e CI |
| `ansi-regex` | 0/0/0/0 | 0/2/0/0 | Desenvolvimento e CI |
| `body-parser` | 0/2/0/1 | 0/0/0/0 | HTTP |
| `brace-expansion` | 0/5/2/1 | 0/0/0/0 | Ferramentas de execução/instalação |
| `braces` | 0/0/0/0 | 0/1/0/0 | Desenvolvimento e CI |
| `cookie` | 0/0/0/1 | 0/0/0/0 | HTTP |
| `cookiejar` | 0/0/0/0 | 0/0/1/0 | Desenvolvimento e CI |
| `cross-spawn` | 0/0/0/0 | 0/2/0/0 | Desenvolvimento e CI |
| `decode-uri-component` | 0/0/0/0 | 0/2/1/0 | Desenvolvimento e CI |
| `dottie` | 0/1/0/0 | 0/0/0/0 | Dados |
| `es5-ext` | 0/0/0/0 | 0/0/0/1 | Desenvolvimento e CI |
| `express` | 0/0/1/1 | 0/0/0/0 | HTTP |
| `flatted` | 0/0/0/0 | 0/2/0/0 | Desenvolvimento e CI |
| `form-data` | 0/0/0/0 | 2/2/0/0 | Desenvolvimento e CI |
| `glob-parent` | 0/0/0/0 | 0/1/0/0 | Desenvolvimento e CI |
| `hosted-git-info` | 0/0/0/0 | 0/0/1/0 | Desenvolvimento e CI |
| `js-yaml` | 0/0/0/0 | 0/3/2/0 | Desenvolvimento e CI |
| `json-schema` | 0/0/0/0 | 1/0/0/0 | Desenvolvimento e CI |
| `json5` | 0/0/0/0 | 0/1/0/0 | Desenvolvimento e CI |
| `lodash` | 0/2/2/0 | 0/0/0/0 | Dados |
| `micromatch` | 0/0/0/0 | 0/0/1/0 | Desenvolvimento e CI |
| `minimatch` | 0/4/0/0 | 0/0/0/0 | Ferramentas de execução/instalação |
| `minimist` | 1/0/0/0 | 0/0/0/0 | Ferramentas de execução/instalação |
| `moment` | 0/2/0/0 | 0/0/0/0 | Dados |
| `moment-timezone` | 0/0/1/1 | 0/0/0/0 | Dados |
| `on-headers` | 0/0/0/1 | 0/0/0/0 | HTTP |
| `path-parse` | 0/0/0/0 | 0/0/1/0 | Desenvolvimento e CI |
| `path-to-regexp` | 0/3/0/0 | 0/0/0/0 | HTTP |
| `picomatch` | 0/0/0/0 | 0/1/1/0 | Desenvolvimento e CI |
| `proxy-addr` | 1/0/0/0 | 0/0/0/0 | HTTP |
| `qs` | 0/1/3/1 | 0/2/0/0 | HTTP |
| `request` | 0/0/0/0 | 0/0/1/0 | Desenvolvimento e CI |
| `semver` | 0/2/0/0 | 0/1/0/0 | Ferramentas de execução/instalação |
| `send` | 0/0/0/1 | 0/0/0/0 | HTTP |
| `sequelize` | 4/1/1/0 | 0/0/0/0 | Dados |
| `serve-static` | 0/0/0/1 | 0/0/0/0 | HTTP |
| `tar` | 1/13/4/0 | 0/0/0/0 | Ferramentas de execução/instalação |
| `tmpl` | 0/0/0/0 | 0/1/0/0 | Desenvolvimento e CI |
| `tough-cookie` | 0/0/0/0 | 0/0/1/0 | Desenvolvimento e CI |
| `underscore` | 1/1/0/0 | 0/0/0/0 | Dados |
| `uuid` | 0/0/1/0 | 0/0/0/0 | Dados |
| `validator` | 0/1/2/0 | 0/0/0/0 | Dados |
| `word-wrap` | 0/0/0/0 | 0/0/1/0 | Desenvolvimento e CI |
| `ws` | 0/0/0/0 | 0/2/1/0 | Desenvolvimento e CI |

## Exposição e mitigação

| Superfície | Exposição na entrega e tratamento |
|---|---|
| HTTP | Express, cookies, rotas e parsing recebem tráfego direto. A composição atual usa rotas fixas, parser simples de query, apenas JSON com limite, proxy de salto único e destinos de redirecionamento fixos. A configuração reduz caminhos afetados aninhados e de roteamento. O uso de versões HTTP corrigidas ainda é necessário antes de exposição pública. [Express](https://github.com/expressjs/express/security/advisories) · [proxy-addr](https://github.com/advisories/GHSA-jqcg-44mw-7w3h) |
| Dados e ORM | As rotas de conta usam SQL vinculado, `where` com chaves fixas e mutações de campos selecionados. Dados de entrada não formam atributos, operadores, SQL interpolado ou opções ORM. A área de conta não interpreta templates ou fusos fornecidos pelo usuário. Sequelize continua sendo dependência de execução sensível e precisa de atualização. [Sequelize](https://github.com/sequelize/sequelize/security/advisories) |
| Instalação e ferramentas | Os caminhos de instalação, resolução de versões e análise de padrões exigem dependências, pacotes e repositórios confiáveis. As rotas desta etapa não recebem arquivos, manifestos ou padrões de glob. O bcrypt usa o artefato nativo já fixado. Instale com `npm ci` em ambiente isolado, com o lockfile revisado. |
| Desenvolvimento e CI | Compilação, testes, YAML, WebSocket de desenvolvimento e ferramentas de fixtures operam no ambiente de desenvolvimento. Falhas nesse ambiente ainda podem afetar credenciais do CI e artefatos distribuídos. Mantenha o ambiente isolado e evite passar entradas não confiáveis às ferramentas históricas. |
| E-mail | O Mail Send v3 usa HTTPS nativo, destino fixo, timeout e rastreamento desabilitado. A fila cifra o conteúdo com uma chave separada e limpa os dados ao finalizar. Os estados de aceite, falha e incerteza descrevem o processamento local. [Integração SendGrid](INTEGRACOES.md#e-mails) |

A aplicação mantém as versões fixadas em 6 de fevereiro de 2021. As mudanças desta etapa mitigam a exposição no código e na configuração, sem alterar o lockfile. Os avisos continuam presentes no retrato das dependências. Antes de uma implantação pública, é necessário migrar para versões suportadas de Node.js e PostgreSQL, atualizar e reauditar as árvores de dependências do back-end e do front-end, usar TLS, separar os papéis de aplicação e de migração e homologar o transporte de e-mail. [Ciclo de suporte do Node.js](https://nodejs.org/en/about/eol) · [Política de versões do PostgreSQL](https://www.postgresql.org/support/versioning/)


## Proteções da integração financeira

- Início e reconciliação exigem sessão, titularidade, CSRF e limite por IP e conta. A entrega financeira do Mercado Pago usa somente um POST específico antes dos middlewares de sessão e CSRF, com limite de 8 KiB e controle de volume por IP. Os retornos por GET redirecionam para a origem da loja e o detalhe continua protegido pela sessão.
- No modo histórico, o IPN fornece apenas um identificador. No modo atual, o servidor autentica o manifesto do Mercado Pago por HMAC-SHA256, com comparação em tempo constante, janela local de cinco minutos e correspondência entre o identificador da query e o corpo. Em ambos os modos, o estado comercial depende de consultar a API do provedor com credenciais do servidor.
- O transporte usa HTTPS e host fixo, sem seguir redirecionamentos. Limita o tempo total e o tamanho da resposta. O navegador recebe somente um endereço HTTPS de checkout validado, com host e preferência correspondentes. O carrinho usa centavos inteiros e o navegador não transmite valor na abertura do pagamento.
- Eventos gravam apenas identificadores e atributos financeiros selecionados. Tokens, respostas completas, identificação do pagador e dados de cartão ficam fora do histórico e dos logs. A solicitação de estorno exige administrador autorizado nominalmente, confirmação explícita e auditoria. O estado financeiro muda somente após leitura validada do fornecedor.

As condições de homologação estão nas [integrações financeiras](INTEGRACOES.md#pagamentos).
