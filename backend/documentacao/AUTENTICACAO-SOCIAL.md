# Autenticação social da MALF

O login e o cadastro usam OAuth 2.0 com código de autorização e OpenID Connect no Express. Cada provedor é opcional e as credenciais ficam exclusivamente no backend. A demonstração oferece o acesso convencional. Os botões na entrada e no cadastro são exibidos de acordo com `GET /api/v1/autenticacao/provedores`.

## Google

1. No Google Cloud, configure a tela de consentimento e um cliente OAuth do tipo **Aplicativo da Web**. Cadastre o retorno exato `https://<API>/api/v1/autenticacao/google/retorno`. Para desenvolvimento com Google, pode ser cadastrado um retorno de loopback permitido pelo provedor.
2. Defina `GOOGLE_AUTENTICACAO_ATIVA=true`, `GOOGLE_CLIENTE_ID` e `GOOGLE_CLIENTE_SEGREDO`. O retorno é calculado a partir de `URL_BACKEND`.
3. Autorize somente `openid email`. A troca do código usa PKCE S256. Na publicação, revise a tela de consentimento, domínio autorizado e a verificação de marca exigida para exibir os dados da aplicação. [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [Políticas de marca do Google](https://developers.google.com/identity/verification/authentication-policy-compliance)

## Apple

1. Associe um Services ID a um App ID principal com Sign in with Apple. Cadastre o domínio e o retorno HTTPS exato `https://<API>/api/v1/autenticacao/apple/retorno`. Use um domínio DNS e um certificado aceito pelo navegador e pela Apple.
2. Defina `APPLE_AUTENTICACAO_ATIVA=true`, `APPLE_CLIENTE_ID` (Services ID), `APPLE_EQUIPE_ID` (Team ID), `APPLE_CHAVE_ID` (Key ID) e `APPLE_CHAVE_PRIVADA` (PEM da chave .p8, com quebras reais ou escapadas como `\n`). O backend gera um segredo ES256 de cinco minutos. Guarde a chave em um gerenciador de segredos.
3. O navegador envia o formulário ao backend. Uma resposta 303 abre uma navegação GET no domínio da API. O ticket opaco passa pela URL apenas nessa troca e é aceito somente com a sessão que iniciou a autorização. O código e o nome ficam cifrados no PostgreSQL até o consumo ou a expiração.
4. O e-mail é lido do token verificado, inclusive quando é um endereço do Private Email Relay. O nome do formulário é opcional e aproveitado na criação da conta. Cadastre os remetentes usados na Apple e valide a entrega pelo SendGrid. [Configuração Sign in with Apple](https://developer.apple.com/documentation/signinwithapple/configuring-your-environment-for-sign-in-with-apple) · [Autorização web](https://developer.apple.com/documentation/signinwithapplerestapi/request-an-authorization-to-the-sign-in-with-apple-server.) · [Botão oficial](https://appleid.apple.com/signinwithapple/button)

## Sessão, contas e homologação

- Configure `URL_FRONTEND` e `URL_BACKEND` para HTTPS, em origens do mesmo site. A loja pode servir a API pelo mesmo domínio. O cookie local é `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. Use o proxy local previsto pela aplicação se ele termina o TLS.
- O backend valida `state`, `nonce`, assinatura RS256, emissor, audiência, prazo e sujeito. A identidade é única por emissor e sujeito. Um desafio tem até 10 minutos de validade e é consumido antes da consulta externa. A sessão é regenerada após o acesso e a loja reaproveita a sincronização do carrinho visitante.
- Na primeira identificação, o backend cria uma conta de cliente com e-mail verificado pelo provedor. Para e-mails externos ao Google Workspace e ao Gmail, a MALF exige também confirmação pelo fluxo local. Vínculos existentes funcionam pelo sujeito mesmo quando o provedor omite o e-mail. Quando o e-mail está ocupado, o cliente precisa entrar com a senha da MALF e vincular o provedor em **Minha conta**. A senha e a autorização do provedor são verificadas nessa operação. Contas administrativas usam a autenticação convencional.
- Sem credenciais completas ou chave Apple válida, o provedor fica desativado. A conta permanece utilizável pelos métodos que já possui. O encerramento de sessão ocorre na MALF.
- Homologue os retornos registrados, consentimento, negativa, sessão e carrinho no domínio final. Na Apple, valide a primeira autorização, Private Relay e o POST entre sites em Safari e Chromium. Planeje rotação de credenciais e registro de remetentes. Os testes locais exercitam sessões e banco reais com respostas controladas nos limites OAuth.

## Corte de fevereiro de 2021

A solução usa os protocolos de código de autorização e APIs criptográficas disponíveis em Node.js 14.15.4. O contrato público e os painéis comerciais usados para registrar clientes, domínios, consentimento e remetentes seguem as exigências dos fornecedores no momento da homologação.
