# Integrações da MALF

O modo demonstrativo roda em separado e usa dados próprios para fretes, CEP, rastreamento e pagamentos. No modo API, a MALF consulta CEP pelo ViaCEP e revalida as cotações e os endereços no PostgreSQL. As integrações externas estão a cargo do servidor.

| Serviço | Fronteira |
|---|---|
| [Autenticação social](AUTENTICACAO-SOCIAL.md) | Autorizar Google e Apple, trocar os códigos e validar as identidades externas |
| `servicos/cep.js` | Consultar endereço postal no ViaCEP |
| `servicos/correios.js` | Reproduzir CalcPrecoPrazo e SRO XML com fixtures históricas |
| `servicos/correios-api.js` | Consultar Preço, Prazo e Rastro no CWS configurado |
| `servicos/pagamentos.js`, `servicos/estornos-pos-venda.js` e `servicos/mercado-pago.js` | Regras financeiras, reconciliação, confirmação de reembolso e cliente HTTPS do Checkout Pro |
| `servicos/emails.js`, `servicos/notificacoes-email.js` e `servicos/modelos-email.js` | Transporte HTTPS, fila transacional e templates de e-mail |

## Google e Apple

A configuração, os fluxos e a homologação estão descritos em [Autenticação social](AUTENTICACAO-SOCIAL.md).

## CEP

O ViaCEP recebe apenas o CEP normalizado em uma URL HTTPS fixa. A API limita o volume de consultas, o tamanho do retorno a 16 KiB e o tempo total a 3 segundos. Valida os dados antes de preencher o formulário. O preenchimento manual funciona também com CEP inexistente no ViaCEP ou falha externa. A transportadora avalia a cobertura de entrega. [Documentação ViaCEP](https://viacep.com.br/)

## Correios em fevereiro de 2021

O adaptador reproduz os contratos históricos de `CalcPrecoPrazo` e do SRO XML. Solicita os códigos à vista 04510 (PAC) e 04014 (SEDEX) com os CEPs, quilogramas e dimensões externas em centímetros. Esta etapa oferece entrega domiciliar regular. A modalidade com retirada em agência, restrição ou entrega domiciliar desativada fica indisponível. A API valida o código pelo padrão S10 e consulta apenas o envio vinculado ao pedido do titular. O horário local do SRO é preservado quando o fornecedor omite o fuso. [Manual de cálculo dos Correios de 2017](https://www.scribd.com/document/418393304/Manual-de-Implementacao-do-Calculo-Remoto-de-Precos-e-Prazos-versao-2-0-05-10-2017-pdf) · [Guia SRO XML dos Correios de 2014](https://ecommerce2.tecnomotor.com.br/ecommerce/php-sigep-master/manual/Rastreamento-de-Objetos-SROXML_28fev14.pdf) · [Padrão UPU S10](https://www.upu.int/UPU/media/upu/files/postalSolutions/programmesAndServices/standards/S10-12.pdf)

O adaptador histórico recebe transporte injetado em testes. Limita a duração da chamada e o retorno XML a 64 KiB. O leitor rejeita DTDs, referências externas e marcação fora do formato previsto. A entrada normal usa o modo configurado no [guia dos Correios atuais](CORREIOS-ATUAIS.md).

### Empacotamento e validade

Use peso em gramas e medidas de uma unidade em centímetros. A API guarda as medidas em milímetros. A variação herda o conjunto completo do produto quando não tem medidas próprias. O peso soma todas as unidades e a embalagem configurada. Para uma caixa, use a maior largura, o maior comprimento e a soma das alturas por unidade, acrescente a espessura da embalagem nas duas faces de cada eixo e arredonde para cima aos centímetros. Os mínimos são 16 × 11 × 2 cm. Aplique o máximo conservador de 100 cm por lado, 200 cm na soma e 30 kg de peso físico. O serviço de transporte determina disponibilidade e precificação cúbica. A regra cobre um volume em posição fixa. [Limites de embalagem dos Correios](https://www2.correios.com.br/sistemas/precosprazos/Formato.cfm)

Configure o CEP real da origem, peso da embalagem em gramas e espessura por face em milímetros no `.env`. As sementes das camisetas deixam as medidas comerciais em branco. A validade padrão é de 900 segundos. A API confere titularidade, composição, endereço e medidas antes e depois da consulta externa e ao usar a cotação. Quantidade, destino, dados logísticos e estoque insuficiente podem exigir nova cotação. Cupom, preço e alterações de estoque com saldo suficiente preservam a tarifa cotada. A confirmação ainda revalida comercialmente itens, endereço, cupom, frete e estoque antes de criar o pedido e reservar o saldo.

## Pagamentos

O checkout cria o pedido com valor definitivo em centavos e um pagamento lógico pendente, com forma nula. O ID e o número do pedido identificam a compra, e as reservas informam seu vencimento. A expedição administrativa precisa de pagamento já aprovado.

### Checkout Pro clássico e corte histórico

O tutorial oficial de 16 de dezembro de 2020 mostra a criação de preferências no Checkout Pro. O de 12 de novembro de 2020 documenta o IPN e a busca manual por referência externa. A notícia de 26 de janeiro de 2021 registra a chegada do PIX ao Checkout Pro em dezembro de 2020 e distingue o lançamento posterior no Checkout Transparente. [Preferências, Mercado Pago 2020](https://www.youtube.com/watch?v=fW2LCsc1TgM) · [IPN, Mercado Pago 2020](https://www.youtube.com/watch?v=DVJ-VfyPT-Y) · [E-Commerce Brasil, janeiro de 2021](https://www.ecommercebrasil.com.br/noticias/mercado-pago-lanca-pix-em-checkout-transparente-2)

O pacote oficial `mercadopago@1.5.1`, publicado em 19 de novembro de 2020, registra `POST /checkout/preferences`, `GET /checkout/preferences/{id}`, `GET /v1/payments/{id}`, `GET /v1/payments/search` e `GET /merchant_orders/{id}`. O modelo histórico contém `items`, `external_reference`, `back_urls`, `notification_url`, filtros de forma e parcelas, `expires`, `expiration_date_from` e `expiration_date_to`. A recuperação por `/checkout/preferences/search` usa a referência atual como evidência e fica pendente de confirmação histórica específica. O Checkout Pro já oferecia PIX no corte. A documentação atual fundamenta o parâmetro opcional `date_of_expiration` no Checkout Pro. A aceitação efetiva dos 30 minutos permanece pendente de homologação da conta.
[SDK oficial 1.5.1, arquivo publicado no npm](https://registry.npmjs.org/mercadopago/-/mercadopago-1.5.1.tgz) · [API de preferências](https://www.mercadopago.com.br/developers/en/reference/online-payments/checkout-pro-preferences/overview) · [Vigência da preferência](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/term-of-preference) · [Vencimento da cobrança](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/expiration-date)

### Ambientes e ativação

| `MERCADO_PAGO_AMBIENTE` | Uso e configuração |
|---|---|
| `teste` | `AMBIENTE=teste`, banco exclusivo e transporte injetado. Deixe o token vazio. |
| `sandbox` | Sandbox legado, padrão das instalações de desenvolvimento já configuradas. Requer token `TEST-` e usa `sandbox_init_point`. IPN ou webhook assinado. |
| `homologacao` | Instância dedicada, HTTPS no frontend e no backend, webhook assinado, token `APP_USR` do vendedor de teste e comprador de teste separado. Usa `init_point`. |
| `producao` | Instância dedicada, HTTPS no frontend e no backend, webhook assinado e token `APP_USR` da conta comercial. Usa `init_point`. |

Mantenha `PAGAMENTO_HABILITADO=false` até a configuração do ambiente correspondente. Use origens, bancos, contas, credenciais e segredos separados por ambiente. A seleção financeira é feita em `MERCADO_PAGO_AMBIENTE`. Nos modos comerciais, configure a execução padrão da API (`AMBIENTE=desenvolvimento`), que mantém o nome histórico. Restrinja o acesso à loja de homologação. Use o ID do recebedor em `MERCADO_PAGO_IDENTIFICADOR_CONTA` e guarde o Access Token e o segredo do webhook no serviço de segredos do servidor. As chamadas HTTPS usam Bearer. A presença de `APP_USR` por si só admite os dois ambientes. Antes de operar, o adaptador consulta a identidade do token e exige o ID cadastrado, o site brasileiro e a classificação de conta de teste compatível. A consulta de pagamento também exige `live_mode=false` em teste e homologação, e `true` em produção. Confirme esses atributos no ambiente real autorizado durante a homologação. [Contas de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/test-accounts) · [Credenciais](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/resources/credentials) · [Consulta de usuários](https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes/servico-consulta-de-usuarios) · [Subir em produção](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/go-to-production)

Aplique a migração `20210206001200` antes de iniciar a versão. Cada tentativa registra ambiente, recebedor, permissão de PIX e limite de parcelas. Reprocessamentos continuam com as condições originais da tentativa. Preferências anteriores à migração continuam no sandbox legado ou nos testes isolados. Uma preferência antiga precisa ser recuperada da API e conferida antes de reutilizar o link. Preserve o banco e a configuração do ambiente de origem enquanto houver pagamentos a conciliar.

No painel **Suas integrações**, selecione a aplicação do Checkout Pro, habilite o evento **Pagamentos** por Webhook e cadastre a rota HTTPS `/api/v1/pagamentos/notificacoes/mercado-pago` na origem de cada instância. Configure o segredo correspondente em `MERCADO_PAGO_SEGREDO_WEBHOOK`. A assinatura HMAC-SHA256 usa `data.id`, `x-request-id` e o timestamp, com tolerância de cinco minutos. A API responde HTTP 200 após gravar o aviso válido. A rotina consulta o recurso autenticado a partir do aviso armazenado, com intervalo de cinco segundos entre rodadas. Falhas preservam o aviso para reprocessamento após um minuto. IPN legado usa `MERCADO_PAGO_URL_NOTIFICACAO` e trata `payment` e `merchant_order` como sinais para consulta autenticada. [Notificações do Checkout Pro](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications)

### Roteiro de homologação comercial

1. Confirme o cadastro e a verificação da conta vendedora com o responsável financeiro. Registre, no painel, as modalidades da conta, as taxas por forma, o prazo de repasse, quem assume os juros do parcelamento e como consultar devoluções e contestações. `MERCADO_PAGO_MAXIMO_PARCELAS` começa em 1. Mantenha `MERCADO_PAGO_PIX=false` até validar chave PIX, disponibilidade na conta e vencimento em relação à reserva. [Condições do checkout](https://www.mercadopago.com.br/ferramentas-para-vender/check-out?matt_tool=38215901) · [Meios de pagamento da conta](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/payment-methods/get)
2. Confira quais opções aparecem no Checkout Pro com uma conta compradora autorizada. A MALF consolida cartão de crédito e PIX habilitado. Boleto segue fora do fluxo com reserva de 30 minutos. O fornecedor informa que a Preferences API pode exibir dinheiro em conta mesmo com exclusão solicitada. Se houver saldo em conta, Linha de Crédito ou outra forma fora das regras da MALF, mantenha produção desabilitada e valide com o fornecedor a configuração disponível para a conta ou formalize o suporte à modalidade antes de ativar. [Exclusão de meios na Preferences API](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/payment-methods)
3. Em homologação, use comprador, cartões e pedidos de teste. Confirme compra aprovada, recusada e pendente. Para PIX, valide no ambiente autorizado a disponibilidade, a expiração e o prazo antes de liberar a modalidade. Confira retorno à loja, HMAC, nova entrega após falha, conciliação pelo pedido, moeda, valor e vínculo com a ordem comercial. Repita a aprovação e verifique uma única baixa de estoque, um uso do cupom e um e-mail aprovado na fila. Teste cancelamento, aprovação após expirar a reserva, duplicidade e reversões. [Compras de teste do Checkout Pro](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases)
4. Concilie pedidos de teste com o painel por ID da preferência, referência externa e ID da cobrança. Valide o procedimento de estorno no painel da conta de teste e confirme a atualização do pedido pela consulta autenticada. Combine responsáveis por divergências, estornos, contestações e devoluções. Registre os resultados da homologação, incluindo o retorno do provedor sobre as modalidades. A autorização de produção depende dessa validação comercial.

O checkout hospedado coleta os dados de cartão. A MALF grava somente identificadores, valores e estados necessários à operação. Mantenha a base histórica em ambiente de desenvolvimento isolado e avalie um runtime com suporte de segurança antes de expor uma instalação pública.

### Idempotência e exceções

O serviço congela o valor, rateia o cupom em centavos pelos itens históricos e contabiliza o frete. Grava a referência antes da chamada externa. Uma recusa HTTP definitiva (400, 401, 403 ou 422) libera uma nova tentativa com referência própria e preserva a recusa na auditoria. Timeout, limitação, falha de servidor e resposta ilegível preservam a referência original. A recuperação consulta por ID conhecido ou busca pela referência e valida a preferência completa. Busca vazia mantém a tentativa em conferência. Resultados múltiplos bloqueiam o redirecionamento para análise. A busca atual do fornecedor cobre os últimos 90 dias. [Busca de preferências](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/search-preferences/get) A preferência expira com a reserva. A MALF permite nova tentativa hospedada na mesma preferência quando o estado e a reserva permitirem.

O servidor verifica identificador, recebedor, ambiente, moeda, valor, modalidade, referência, estado e preferência associada por uma ordem comercial autenticada. Uma divergência bloqueia nova abertura do checkout e exige análise financeira. O retorno do comprador redireciona para o detalhe do pedido. O detalhe pode solicitar uma consulta autenticada pela referência persistida. O estado apresentado vem do backend. Enquanto a reserva estiver válida, uma aprovação baixa o estoque e consolida o cupom na transação correspondente. O cancelamento encerra o pedido localmente e libera suas reservas. Um link já aberto pode continuar válido até o vencimento informado ao fornecedor. Recebimentos após liberação, duplicidades e reversões anteriores à expedição seguem para análise. Uma divergência pendente impede o avanço da expedição. A atualização da entrega pode continuar para pedidos já postados com aprovação registrada. Estorno e contestação preservam o histórico e o estoque físico. A recomposição depende da devolução efetiva e do procedimento comercial.

IDs de administradores autorizados a solicitar estorno ficam em `PAGAMENTO_RESPONSAVEIS_ESTORNO`, separados por vírgula. Uma confirmação explícita gera uma solicitação auditada por cobrança. Qualquer efetivação manual requer procedimento financeiro próprio no ambiente do fornecedor. A MALF atualiza estorno parcial, integral e contestação quando a API financeira os confirma. Consulte a operação das rotinas e os comandos manuais. [Checkout e pedidos](../README.md#checkout-e-pedidos)

A demonstração usa dados locais. A integração controlada usa rotas, sessões e banco reais da MALF com respostas externas simuladas. Sandbox oficial exige contas de teste do fornecedor e validação dos contratos reais. Homologação comercial inclui validação operacional, reconciliação com relatórios do fornecedor e definição de responsáveis por estornos, divergências e devoluções.

### Reembolsos do pós-venda

O processo administrativo usa a cobrança original do Checkout Pro e os responsáveis ativos definidos em `PAGAMENTO_RESPONSAVEIS_ESTORNO`. A aplicação registra e concilia o valor. O responsável efetiva o reembolso no painel autorizado do Mercado Pago.

1. Autorize o reembolso no detalhe da solicitação. A MALF consulta a cobrança autenticada, atualiza o estado financeiro e leva à fila de estornos o valor calculado em centavos. Pagamentos contestados, divergentes, estornados ou com saldo insuficiente impedem nova autorização.
2. No painel do ambiente correspondente, encontre a cobrança pelo identificador e confira se o reembolso é integral ou parcial. Em caso de retorno ambíguo do painel, consulte o histórico financeiro antes de tentar novamente. A MALF mantém apenas um estorno em aberto por cobrança para evitar que o mesmo saldo seja autorizado em paralelo. Uma solicitação genérica de estorno aberta no painel financeiro também ocupa esse saldo.
3. Informe o identificador do reembolso no detalhe da solicitação. A API consulta o reembolso específico e a cobrança original em endpoints autenticados. Ela exige um reembolso aprovado, criado após a autorização local, referente à mesma cobrança e com valor igual ao autorizado. O valor precisa constar do total de reembolsos confirmado no pagamento e apenas uma solicitação pode se apropriar do mesmo identificador. Uma divergência mantém o pós-venda aguardando conciliação. O estado financeiro da cobrança continua a refletir o provedor.
4. Confira o histórico da solicitação e a ficha financeira do pedido. A vinculação ao reembolso fica auditada com operador, identificadores e valor. A operação no painel externo exige controle de acesso financeiro próprio. Faça a homologação com contas de teste, incluindo cartão e PIX quando habilitado, reembolso parcial e integral, duplicidade, divergência e indisponibilidade.

O Mercado Pago já documentava devoluções em novembro de 2020. A consulta autenticada de reembolso específico segue a referência atual da Payments API, sem dependências extras. A compatibilidade histórica do endpoint específico e o comportamento do painel para cada modalidade devem ser confirmados na homologação. [Devoluções em 2020](https://www.youtube.com/watch?v=JXzDIos_fRA) · [Consultar reembolso específico](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api-payments/get-refund/get)

## E-mails

### Contrato e compatibilidade

A MALF usa o `POST https://api.sendgrid.com/v3/mail/send` com chave Bearer, um destinatário por mensagem e conteúdo `text/plain` seguido de `text/html`. O HTML é renderizado no monólito e usa uma estrutura compartilhada com a identidade da MALF. Cliques e aberturas ficam desabilitados. O argumento externo `malf_email_id` contém apenas o identificador da fila e permite correlacionar eventos. A API aceita HTTP `202` como submissão recebida. O evento `delivered`, quando observado no SendGrid, indica aceite pelo servidor destinatário. A MALF não registra esse evento e o aceite do servidor também não prova chegada à caixa de entrada. [Mail Send v3](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send) · [Referência de eventos](https://www.twilio.com/docs/sendgrid/for-developers/tracking-events/event)

O Mail Send v3, a autenticação por chave e o Event Webhook já existiam em fevereiro de 2021. O cliente usa HTTPS nativo do Node.js 14.15.4 e o destino global, com o contrato histórico. Regras atuais de conformidade dos destinatários, como as publicadas por Gmail e Yahoo em 2024, se aplicam à homologação de hoje. [Histórico oficial do SDK](https://github.com/sendgrid/sendgrid-nodejs/blob/main/CHANGELOG.md) · [Regras contemporâneas de envio](https://www.twilio.com/docs/sendgrid/concepts/inbox-provider-insights)

### Configuração

| Variável | Valor |
|---|---|
| `EMAIL_MODO` | `desabilitado` por padrão. Em `AMBIENTE=demonstracao`, o padrão é `demonstracao`. Para envio real, defina `sendgrid` em `AMBIENTE=desenvolvimento`. A configuração real é recusada nos ambientes de teste e demonstração. |
| `EMAIL_AMBIENTE` | Obrigatório com SendGrid. Use `homologacao` ou `producao`. |
| `EMAIL_DESTINATARIOS_TESTE` | Caixas de teste autorizadas, separadas por vírgulas. Obrigatória em homologação. Em produção, deixe vazia. |
| `EMAIL_REMETENTE` | Endereço no domínio autenticado no SendGrid. O nome de exibição é MALF. |
| `EMAIL_RESPONDER_PARA` | Caixa monitorada para respostas. Se omitida, usa o remetente. |
| `EMAIL_API_CHAVE` | Chave restrita a **Mail Send**, mantida no ambiente do servidor. |
| `EMAIL_FILA_CHAVE` | Segredo separado de 32 bytes aleatórios, codificado em 64 caracteres hexadecimais. Todas as instâncias com acesso à mesma fila devem usar a mesma chave. |
| `EMAIL_TIMEOUT` | Tempo total da chamada em milissegundos, de 1 a 15000. Padrão de 5000. |
| `EMAIL_INTERVALO_SEGUNDOS` | Intervalo entre rodadas da fila, de 1 a 300 segundos. Padrão de 5. |
| `URL_FRONTEND` | Origem pública HTTPS da loja para os links do e-mail. |

Aplique a migração `20210206001100` antes de iniciar a API. Instalações que já usam SendGrid precisam adicionar `EMAIL_AMBIENTE`. Em homologação, use uma instância isolada da loja com banco, chave da fila, chave Mail Send e identidade de envio próprios. Use apenas contas e pedidos de teste. A lista de destinatários é conferida antes da chamada HTTP, inclusive para mensagens já na fila. Nos modos desabilitado e demonstração, novos eventos de e-mail não entram na fila. Os testes usam um transporte injetado e PostgreSQL exclusivo. Guarde a chave da API e a da fila no gerenciador de segredos. Planeje a rotação da chave da fila depois de concluir as mensagens pendentes que usam a chave atual.

### Processamento e operação

A transação de negócio grava o evento de e-mail com uma chave única. O processador consulta somente eventos já confirmados, reserva cada mensagem em uma instrução SQL curta e chama o SendGrid fora da transação. A recuperação usa até quatro tentativas no total, com esperas mínimas de 1, 5 e 30 minutos e respeito a `Retry-After` dentro da validade da mensagem. A fila descarta códigos expirados, substituídos ou já consumidos e purga o conteúdo cifrado ao finalizar.

Respostas HTTP `429`, `503` e falhas de conexão identificadas antes do envio admitem retentativas. As demais respostas 4xx, exceto `408`, e destinatários fora da lista de homologação ficam em `falha`. HTTP `408`, os demais 5xx, timeouts, respostas inesperadas, conexões interrompidas com resultado desconhecido e reservas vencidas ficam em `incerto`, sem reenvio automático. Confira o estado no SendGrid antes de qualquer reenvio manual. Um código de conta pode ser reemitido pelos fluxos de verificação ou recuperação. Para monitoramento, consulte os contadores por estado com `SELECT estado, count(*) FROM fila_emails GROUP BY estado`. Os logs de falha contêm somente identificador da fila, tipo e código sanitizado. O conteúdo do fornecedor e os dados da mensagem ficam fora dos logs.

A deduplicação local protege reprocessamentos dos eventos de negócio e a concorrência entre instâncias. A decisão de suspender envios de resultado incerto reduz a possibilidade de duplicar mensagens, com risco residual de um e-mail não ser submetido. O Mail Send não fornece garantia de envio exatamente uma vez pela chave local. Os metadados finais conservam as chaves de deduplicação. A política de retenção desses metadados deve considerar a janela de reprocessamento do negócio. [Contrato Mail Send](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send)

### Homologação

1. Configure a autenticação do domínio no SendGrid e publique no DNS os registros fornecidos para esse ambiente. Com segurança automatizada, os CNAMEs delegam ao SendGrid a manutenção do SPF do domínio de retorno e dos seletores DKIM. Preserve os registros dos demais serviços de envio. Valide a identidade do remetente no painel. [Autenticação de domínio](https://www.twilio.com/docs/sendgrid/ui/account-and-settings/how-to-set-up-domain-authentication)
2. Confira o TXT de DMARC em `_dmarc` e o alinhamento do domínio visível em `From` com SPF ou DKIM. Use a política definida pelo responsável pelo domínio e confirme `spf=pass`, `dkim=pass` e `dmarc=pass` nos cabeçalhos recebidos. [DMARC](https://www.twilio.com/docs/sendgrid/ui/sending-email/dmarc)
3. Use uma chave restrita a **Mail Send** e configure a lista de caixas autorizadas antes de habilitar o envio. Para validar apenas o formato, use o Sandbox Mode oficial em uma requisição isolada. O sandbox retorna `200` e não entrega mensagens. [Chaves de API](https://www.twilio.com/docs/sendgrid/ui/account-and-settings/api-keys) · [Sandbox Mode](https://www.twilio.com/docs/sendgrid/for-developers/sending-email/sandbox-mode)
4. Dispare cada cenário pela loja de homologação. Registre tipo, horário, ID da fila, estado `aceito` após HTTP `202`, evento no painel **Activity** do SendGrid e recebimento na caixa autorizada, indicando entrada ou spam. Busque no painel por destinatário, assunto e período. Em caso de `deferred`, `bounce`, `dropped` ou supressão, registre o motivo e trate a causa antes de repetir. Confira remetente, endereço de resposta, assunto, HTML, texto simples e link HTTPS. Envie uma resposta de teste e confirme que chega à caixa monitorada. Registre evidências sem expor credenciais ou códigos de conta. [Email Activity Feed](https://www.twilio.com/docs/sendgrid/ui/analytics-and-reporting/email-activity-feed)

| E-mail | Ação e verificação específica |
|---|---|
| Boas-vindas | Cadastre uma conta de teste e abra `/#/entrar`. |
| Verificação | No cadastro ou reenvio, abra `/#/verificar-email` e confirme uma única vez. Prazo de 24 horas. |
| Redefinição de senha | Solicite a recuperação e abra `/#/redefinir-senha` para salvar uma nova senha. Prazo de 30 minutos. |
| Senha alterada | Conclua a redefinição e valide o link para `/#/recuperar-senha`. |
| Pedido registrado | Confirme a compra e confira número, total e link para o pedido. |
| Pagamento aprovado | Confirme que o pagamento pendente não gera esse e-mail. Depois, aprove um pagamento de teste e confira o total e a situação no pedido. |
| Pedido cancelado | Cancele outro pedido e confira a situação no link. |
| Pedido postado | Informe a postagem com rastreamento válido e confira o link para o pedido. |
| Código de rastreamento | Use a mesma postagem e confira o código e o link para o pedido. |
| Pós-venda | Confira uma mensagem por evento de solicitação recebida, aprovada, recusada, instruções de postagem, mercadoria recebida, reembolso confirmado, substituição postada e conclusão. Valide o link autenticado `/#/conta/pos-venda/{id}` em HTML e texto simples. |

A fila registra as notificações de pós-venda na mesma transação da mudança de situação. O envio usa o endereço verificado da conta titular e revalida esse endereço antes de entregar a mensagem. Os detalhes da devolução, códigos de postagem e dados financeiros ficam acessíveis após autenticação na loja. Para destinatários com endereço privado da Apple, cadastre as origens de envio usadas pelo SendGrid no Apple Developer e confira a autenticação SPF e DKIM do remetente durante a homologação. [Private Email Relay da Apple](https://developer.apple.com/help/account/capabilities/configure-private-email-relay-service)

O painel Activity e as caixas autorizadas fornecem a evidência da homologação manual. Avalie o Event Webhook se a operação exigir alertas automáticos de rejeição ou confirmação de entrega na MALF. Nesse caso, valide a assinatura, deduplique por `sg_event_id` e correlacione por `malf_email_id`. [Referência de eventos](https://www.twilio.com/docs/sendgrid/for-developers/tracking-events/event)
