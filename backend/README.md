# API MALF

API REST em monólito MVC com serviços. A API implementa autenticação convencional, gerenciamento de conta e administração de produtos, categorias, imagens, estoque e cupons no PostgreSQL. O carrinho integrado atende visitantes e contas autenticadas. As funcionalidades comerciais seguem os [contratos da API](CONTRATOS-API.md). A loja continua utilizável em modo demonstrativo.

## Executar localmente

Use **Node.js 14.15.4**, **npm 6.14.10** e **PostgreSQL 13** em ambiente isolado. Crie um banco vazio para a API e um usuário PostgreSQL com acesso a esse banco. Copie `.env.example` para `.env`, preencha `BANCO_USUARIO`, `BANCO_SENHA` conforme o servidor PostgreSQL e gere um valor para `SESSAO_SEGREDO` com o comando abaixo. O servidor usa apenas o loopback por padrão.

```sh
cd backend
node -v
npm -v
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm ci
npm run banco:migrar
npm run banco:semear
npm run dev
```

`npm install` também está configurado com o corte de datas. Use `npm ci` para reproduzir o lockfile independente. `npm start` inicia o mesmo servidor. As sementes cadastram a categoria `camisetas` e as duas camisetas do catálogo demonstrativo, com os preços, a grade e as estampas existentes. Uma reexecução mantém os produtos já presentes pelo SKU. A etapa de criação do administrador é independente.

`GET http://localhost:3000/api/saude` devolve `{"estado":"ok"}`. O processo verifica as estruturas de sessão, autenticação, catálogo e carrinho antes de ouvir. O endpoint verifica a resposta HTTP do processo. Em `/api/v1/autenticacao`, `GET /sessao` devolve a sessão ou `{ "sessao": null }`, `GET /csrf` devolve o desafio vinculado ao cookie e os inícios sociais devolvem o redirecionamento de falha definido no contrato enquanto os provedores estiverem indisponíveis.

Em `frontend/`, use `npm run dev` com `VUE_APP_SIMULACAO=false`, `VUE_APP_BASE_API=/api/v1` e `MALF_PROXY_API=http://localhost:3000` em `.env.development.local`. Isso encaminha API e imagens locais pela origem da loja. Use o mesmo hostname nas origens configuradas em `URL_FRONTEND` e `URL_BACKEND`. Para servir o build, configure o servidor HTTP para encaminhar `/api/` ao back-end. Para a demonstração separada, use `VUE_APP_SIMULACAO=true`.

Configure `DIRETORIO_IMAGENS` antes de semear o catálogo e use o mesmo diretório no servidor. O padrão é `armazenamento-local/imagens`, relativo à raiz do projeto. Cada banco precisa de seu próprio diretório. O processo deve ter acesso de leitura e escrita. Faça backup do diretório junto com o PostgreSQL para preservar as fotos. As sementes compartilham os dados e ativos da demonstração no front-end. Os produtos da semente mantêm as quantidades demonstrativas existentes e não têm promoção, dimensões de frete ou validação comercial de estoque.

## Carrinho e cupons

Aplique as migrações antes de iniciar a API integrada. A migração `20210206000700` grava a referência de preço na linha e adiciona o limite de uso por cliente. A sacola usa o cookie da sessão e persiste no PostgreSQL. O login renova a sessão e a sincronização consolida a sacola visitante com a da conta, respeitando o saldo livre e mantendo um único cupom válido.

O painel de cupons fica em `/#/administracao/cupons`. A conta administrativa pode criar, consultar, editar e desativar códigos. A listagem usa paginação. As sementes contêm apenas o catálogo e as categorias demonstrativas. Os cupons de teste ficam restritos ao banco isolado. No modo demonstrativo, o cupom local `MALF10` continua disponível.

## Enviar e-mails

O servidor oferece nove modelos de e-mail transacional em HTML e texto simples. O modo padrão mantém os envios desabilitados. Aplique a migração da fila antes de iniciar a API. Para habilitar o SendGrid, siga a [configuração e homologação de e-mails](documentacao/INTEGRACOES.md#e-mails).

## Criar o primeiro administrador

Confirme a titularidade do endereço com o operador e escolha um e-mail ainda sem conta. Execute num terminal interativo apontado ao banco correto após aplicar as migrações. O comando solicita duas vezes a senha sem exibi-la. A operação é exclusiva e recusa a criação se já houver um administrador.

```sh
npm run conta:administrador -- operador@example.com "Nome completo"
```

## Verificar

```sh
npm run lint
npm test
npm run auditar:datas
```

Os testes HTTP usam Supertest e um armazenamento isolado em memória. Para executar a suíte PostgreSQL, configure todos os campos necessários de `BANCO_TESTE_*` no `.env`. Crie um banco distinto com nome terminado em `_teste` e use um usuário sem acesso ao banco principal. Aplique a preparação do banco de testes.

```sh
npm run banco:migrar -- --env teste
npm run banco:semear -- --env teste
```

No PowerShell, execute `$env:BANCO_TESTE_EXECUTAR = 'true'` e então `npm test`. Em um shell POSIX, execute `BANCO_TESTE_EXECUTAR=true npm test`. A suíte verifica cadastro, sessão, concorrência, permissões, catálogo, imagens, carrinho e cupons com PostgreSQL. Os cenários REST gravam registros de teste no banco isolado com identificadores exclusivos. O teste de integridade de pedidos usa uma transação revertida. Os cenários de integração são habilitados por `BANCO_TESTE_EXECUTAR`. A homologação com fornecedores exige credenciais próprias e ambientes de homologação.

O Node.js 14, o PostgreSQL 13 e as bibliotecas históricas requerem atualização e nova revisão de segurança antes de uma implantação pública. [Arquitetura](documentacao/ARQUITETURA.md) · [Banco de dados e DER](documentacao/BANCO-DE-DADOS.md) · [Segurança](documentacao/SEGURANCA.md) · [Integrações](documentacao/INTEGRACOES.md)

## Endereços, fretes e expurgo

O ambiente API consulta CEP pelo ViaCEP. O frete inicia em modo indisponível. Para configurar PAC, SEDEX e rastreamento, siga o [guia dos Correios atuais](documentacao/CORREIOS-ATUAIS.md). O adaptador de 2021 continua coberto pelas [fixtures históricas](documentacao/INTEGRACOES.md).

Execute o expurgo explicitamente no ambiente desejado com `npm run carrinhos:expurgar -- --executar` e confira se `AMBIENTE`, o banco configurado e o segredo de sessão são os da instância em manutenção. `CARRINHO_RETENCAO_DIAS` tem padrão de 30. Cada transação remove até 200 carrinhos visitantes elegíveis e o banco remove os itens e cotações transitórios. Carrinhos de conta e os vínculos com sessões, sincronizações e revisões comerciais são preservados. Carrinhos bloqueados podem ser processados na próxima execução.

## Checkout e pedidos

1. Entre na conta, monte o carrinho e aplique o cupom, se houver.
2. Use um endereço salvo, cadastre um durante o checkout ou informe o endereço da entrega. Consulte PAC ou SEDEX e selecione a modalidade.
3. Revise os itens, as quantidades e o valor definitivo. Confirme a revisão para receber o número do pedido e a data-limite da reserva.
4. Continue no Mercado Pago pela tela de confirmação ou em **Minha conta**. O pedido e os estados financeiros ficam disponíveis no histórico e no painel administrativo. A operação local usa pagamento desabilitado por padrão.

Configure `PEDIDO_RESERVA_SEGUNDOS` para definir o prazo da reserva, com padrão de 1800 segundos. O servidor executa a expiração na inicialização e agenda a próxima execução após cada rodada. `PEDIDO_EXPIRACAO_INTERVALO_SEGUNDOS` tem padrão de 60. Cada pedido expirado libera estoque e compromisso de cupom na mesma transação.

Para validar com o banco isolado, aplique `npm run banco:migrar -- --env teste` e `npm run banco:semear -- --env teste`, usando um diretório de imagens exclusivo. Com `BANCO_TESTE_EXECUTAR=true`, `npm test -- checkout.test.js pedidos.test.js` executa as suítes com concorrência real e respostas controladas dos Correios. Os testes `pagamentos.test.js` e `webhooks.test.js` usam o mesmo PostgreSQL isolado e respostas controladas exclusivamente na borda do Mercado Pago. O PostgreSQL 13.1 acusou `Realocação Inválida da DLL do Sistema` dentro da caixa restrita do Windows. Os mesmos binários iniciaram fora dela em um diretório exclusivo acessível apenas pelo loopback. A validação histórica usou esse PostgreSQL 13.1 com Node.js 14.15.4. O PostgreSQL 18.4 foi usado na rodada preliminar.

O servidor consulta avisos assinados gravados entre rodadas de cinco segundos e agenda a conciliação quando o pagamento está ativo. `PAGAMENTO_CONCILIACAO_INTERVALO_SEGUNDOS` tem padrão de 300. A rotina reaplica avisos verificados pendentes e busca pagamentos por referência em até cinco páginas de 50 por pedido. A janela local ordinária é de 180 dias e inclui pendências, contestações e divergências mais antigas.

Use `npm run pedidos:expirar -- --executar` e `npm run pagamentos:reconciliar -- --executar` com `AMBIENTE` e o banco da instância definidos para execução manual. Esses comandos e o servidor usam os mesmos bloqueios de sessão do PostgreSQL. As leituras do fornecedor ocorrem fora das transações de negócio. Em operação, mantenha a API supervisionada e capture falhas sanitizadas. Configure intervalo `0` somente quando um agendador externo assumir a rotina correspondente. Nesse caso, monitore a execução e o código de saída do comando. Ambas as rotinas devem usar conexão com afinidade à sessão PostgreSQL, como conexão direta ou pool em modo de sessão.

Consulte os [contratos HTTP](CONTRATOS-API.md), as [regras transacionais](documentacao/BANCO-DE-DADOS.md) e a [configuração do Mercado Pago](documentacao/INTEGRACOES.md#pagamentos).

## Acesso social e pós-venda

Aplique as migrations 015 e 016 para atualizar uma base existente. Configure Google e Apple e consulte os retornos exatos no [guia de autenticação social](documentacao/AUTENTICACAO-SOCIAL.md). O [guia de pós-venda](documentacao/POS-VENDA.md) descreve operação, estoque, reembolsos e homologação. Os contratos públicos estão em [CONTRATOS-API.md](CONTRATOS-API.md).
