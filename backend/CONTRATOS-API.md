# Contratos da API MALF

O front-end usa a base `/api/v1`. Os recursos abaixo são a proposta que seus serviços consomem. As integrações externas serão implementadas no servidor.

## Convenções

Respostas bem-sucedidas usam JSON diretamente, sem envelope, exceto onde a tabela indica um objeto com campos nomeados. Criação retorna `201`, leituras e alterações retornam `200` e operações sem corpo retornam `204`. Identificadores são opacos e podem ser strings ou números. Use datas ISO 8601, valores em BRL com até duas casas decimais, CEP/CPF/telefone como strings de dígitos e UFs com duas letras. O servidor faz cálculo monetário em centavos ou decimal exato.

As listagens paginadas respondem com `{ itens, pagina, porPagina, total }`. A página começa em 1. O catálogo solicita 12 registros e a administração solicita 20. O limite do servidor é 50. Devolva o tamanho e a página solicitados quando estiverem nos limites, inclusive para uma página além do total, que retorna `itens: []`. Aplique filtros antes da paginação e use desempate estável por identificador. As listagens explicitamente tipadas como arrays seguem seus próprios contratos.

Erros retornam JSON com campos seguros para exibição. Valores em `campos` são mensagens de texto simples e as chaves correspondem ao formulário.

```json
{
  "erro": {
    "codigo": "validacao",
    "mensagem": "Confira os dados informados.",
    "campos": { "cep": "Informe oito dígitos." }
  }
}
```

| HTTP | Uso |
|---|---|
| 400 | JSON inválido ou parâmetros malformados |
| 401 | Sessão ausente/expirada em recurso privado, ou credenciais incorretas |
| 403 | Permissão insuficiente ou CSRF inválido. Use `csrf-invalido` neste último caso |
| 404 | Recurso inexistente ou pertencente a outra conta |
| 409 | Estoque/preço alterado, versão conflitante, resumo ou cotação expirados ou conflito de idempotência |
| 422 | Erros de validação, CEP inválido ou modalidade incompatível |
| 429 | Limite de tentativas, com `Retry-After` quando aplicável |
| 500 / 503 | Falha interna ou indisponibilidade de fornecedor |

## Sessão, conta e endereços

Um navegador pode ter sessão anônima para carrinho e CSRF. O identificador do carrinho fica em cookie opaco gerenciado pelo servidor. Sessões autenticadas usam cookie `HttpOnly`, `Secure` e `SameSite` apropriado. Preferir hospedar SPA e API na mesma origem. Entre origens, autorizar explicitamente os domínios de front-end, habilitar credenciais e permitir `Content-Type`, `X-CSRF-Token` e `Idempotency-Key` no preflight. A API valida cabeçalhos de origem e CSRF em operações mutáveis. Servir respostas de sessão e dados privados com `Cache-Control: no-store`. O cliente mantém o desafio CSRF em memória, usa cookies com `credentials: include` e invalida seu desafio ao entrar, sair ou receber expiração.

O modelo de sessão é `{ id, nome, email, perfil, emailVerificado }`, com `perfil` igual a `cliente` ou `administrador`. O servidor autoriza cada operação por usuário, propriedade do recurso e permissão, além de bloquear elevação de privilégio no cadastro e na edição de perfil.

| Método e recurso | Acesso | Entrada e resultado |
|---|---|---|
| GET `/autenticacao/csrf` | Público | `{ csrf }`, vinculado à sessão anônima ou autenticada |
| GET `/autenticacao/sessao` | Público | `{ sessao }`. Para visitante, `{ sessao: null }` ou `401` |
| POST `/autenticacao/cadastro` | Público | `{ nome, email, senha, confirmacaoSenha? }` → `201 {}` para entrada válida, inclusive quando o e-mail já está registrado |
| POST `/autenticacao/entrar` | Público | `{ email, senha }` → `{ sessao }` e cookie atualizado |
| POST `/autenticacao/sair` | Sessão | Revoga a sessão e responde `204` |
| POST `/autenticacao/recuperacao` | Público | `{ email }` → resposta genérica `204` para contas conhecidas ou desconhecidas |
| POST `/autenticacao/redefinicao` | Público | `{ codigo, senha, confirmacaoSenha? }` → `204` e revogação das sessões da conta |
| POST `/autenticacao/verificacao` | Público | `{ codigo }` → `204` |
| POST `/autenticacao/verificacao/reenviar` | Sessão | Reenvia verificação → `204` |
| GET `/usuarios/me` | Sessão | Dados do perfil com os campos públicos da sessão |
| PATCH `/usuarios/me` | Sessão | `{ nome }` → perfil atualizado |
| PATCH `/usuarios/me/senha` | Sessão | `{ senhaAtual, senha, confirmacaoSenha? }` → `204` e revogação das sessões da conta |
| GET `/enderecos` | Sessão | `Endereco[]` da conta |
| POST `/enderecos` | Sessão | `Endereco` sem ID → endereço criado com `id` |
| PATCH `/enderecos/{id}` | Sessão, titular | Campos editáveis de `Endereco` → endereço atualizado |
| DELETE `/enderecos/{id}` | Sessão, titular | `204` |
| PUT `/enderecos/{id}/principal` | Sessão, titular | Endereço principal atualizado |
| GET `/enderecos/cep/{cep}` | Público | `{ cep, rua, bairro, cidade, estado }` |

`Endereco` contém `id?`, `destinatario`, `identificacao?`, `cep`, `rua`, `numero`, `complemento?`, `bairro`, `cidade`, `estado` e `principal` (leitura). O destinatário usa o nome da conta quando omitido no cadastro. O primeiro endereço é principal. Ao removê-lo, o endereço restante mais antigo assume a função. A consulta de CEP retorna `422 cep-invalido`, `404 cep-inexistente` ou `503 cep-indisponivel`. O cadastro manual é independente da consulta.

O servidor gera códigos imprevisíveis, de uso único e com prazo, limita tentativas e envia os links para `/#/redefinir-senha?codigo=…` e `/#/verificar-email?codigo=…`. A tela captura e remove o parâmetro da rota.

### Google e Apple

| Método e caminho | Contrato |
| --- | --- |
| `GET /autenticacao/provedores` | `{ provedores: ["google", "apple"] }` com os provedores ativos. |
| `GET /autenticacao/:provedor/inicio` | Inicia o login ou cadastro no navegador e responde 303 para o provedor. |
| `GET /autenticacao/google/retorno` | Callback OAuth com `state` e `code` ou erro do provedor. |
| `POST /autenticacao/apple/retorno` | Callback `application/x-www-form-urlencoded`. Emite 303 para `GET /autenticacao/apple/conclusao`, que exige o cookie de sessão original para consumir o ticket. |
| `GET /autenticacao/identidades` | Para sessão autenticada, retorna `{ vinculados, podeVincular }`. |
| `POST /autenticacao/:provedor/vinculo` | Exige sessão, CSRF e `{ senha }`. Retorna `{ endereco }` para a autorização do provedor. |

O retorno final responde 303 para `/#/autenticacao/retorno` na origem configurada. A consulta `vinculada=1` indica sucesso do vínculo. A consulta `erro` representa `autenticacao`, `cancelada`, `indisponivel` ou `vinculo`. A loja restaura a sessão, sincroniza o carrinho e valida o destino interno. Os demais contratos de sessão e logout são os convencionais. [Configuração e segurança do OAuth](documentacao/AUTENTICACAO-SOCIAL.md)

## Catálogo, carrinho e fretes

`Produto` possui `id`, `nome`, `sku`, `categoria` (identificador), `cor`, `descricao`, `caracteristicas[]`, `preco`, `precoOriginal?`, `imagem`, `textoAlternativoImagem`, `imagens[]`, `destaque`, `ativo`, `estoque` e `variacoes[]`. Use `estoque` como mapa de tamanho para unidades em produtos simples. Cada variação tem `id`, `cor`, `tamanho`, `estoque` e `preco?`. Se houver variações, elas são a fonte de disponibilidade e o estoque simples fica vazio. `Categoria` contém `{ id, rotulo }`. Seu ID é textual, com letras minúsculas, dígitos e hífens.

`Carrinho` tem `{ itens, subtotal, desconto, cupom, total, quantidadeItens, avisos }`. Os campos `subtotalCentavos`, `descontoCentavos` e `totalCentavos` dão os mesmos valores em inteiros e `total` abrange os produtos com desconto aplicado. `cupom` é código ou `null`. Cada linha tem `{ linhaId, produto, variacaoId, tamanho, cor, quantidade, disponivel, preco, subtotal, precoCentavos, subtotalCentavos }`. `produto` traz os campos de identificação e exibição da peça. A linha inclui o ID da oferta também na grade simples. `disponivel` é o saldo livre da opção, limitado à quantidade comercial. Uma linha com quantidade maior que o saldo mantém nome, cor e tamanho para ajuste ou remoção e fica fora do subtotal até ser ajustada. `avisos` contém mensagens de ajustes de quantidade, mudanças de preço e revalidação de cupom. A consulta pode informar `sincronizacaoPendente: true` quando ainda houver um carrinho visitante associado à sessão.

| Método e recurso | Acesso | Entrada e resultado |
|---|---|---|
| GET `/produtos` | Público | `busca`, `categoria`, `cor`, `tamanho`, `disponivel=true\|false`, `destaque=true\|false`, `ordem=padrao\|crescente\|decrescente`, `pagina`, `porPagina` → página de produtos ativos |
| GET `/produtos/{id}` | Público | Produto ativo e publicado, em categoria ativa, ou `404` |
| GET `/categorias` | Público | `Categoria[]` com categorias ativas |
| GET `/imagens-produtos/{nome}` | Público ou administrador | JPEG gerenciado vinculado a produto visível. Administradores podem visualizar fotos de produtos em edição |
| GET `/carrinho` | Visitante ou sessão | `Carrinho`, inclusive vazio |
| DELETE `/carrinho` | Visitante ou sessão | Remove todas as linhas e o cupom e devolve `Carrinho` vazio |
| POST `/carrinho/itens` | Visitante ou sessão | `{ produtoId, tamanho, variacaoId?, quantidade? }` → `201` com carrinho atualizado. A quantidade padrão é 1 |
| PATCH `/carrinho/itens/{linhaId}` | Visitante ou sessão | `{ quantidade }` → carrinho atualizado |
| DELETE `/carrinho/itens/{linhaId}` | Visitante ou sessão | Carrinho atualizado |
| POST `/carrinho/sincronizacao` | Sessão | Mescla o carrinho anônimo associado no servidor e devolve `Carrinho`. A requisição usa apenas o vínculo gerado na rotação de sessão, consumido uma vez em transação |
| PUT `/carrinho/cupom` | Visitante ou sessão | `{ codigo }` → carrinho atualizado |
| DELETE `/carrinho/cupom` | Visitante ou sessão | Carrinho atualizado |
| POST `/fretes/cotacoes` | Visitante ou sessão | `{ cep?, enderecoId?, produtoId?, variacaoId?, tamanho? }` → `{ id, opcoes, expiraEm }`. Exige CEP ou endereço da conta. Sem produto explícito, cota o carrinho |
| POST `/carrinho/resumo` | Visitante ou sessão | `{ cep?, enderecoId?, endereco?, cotacaoId, codigoFrete }` → resumo do carrinho com `frete`, total com frete e `id: null`. Aceita `endereco.cep` do cliente anterior. A revisão persistida e os campos de pagamento ficam para a etapa de pedidos |

O carrinho admite 100 opções e até 999.999 unidades. Adições repetidas somam unidades na mesma linha e respondem `409 estoque-alterado` quando excedem o saldo. Na sincronização, a conta tem prioridade na ordem dos itens e no cupom vigente. A API ajusta as quantidades ao saldo livre, descarta ofertas indisponíveis e tenta reaproveitar o cupom visitante quando o cupom da conta estiver ausente ou inelegível. O saldo do carrinho é consultado sem criar reservas.

O preço da variação vigente prevalece quando definido. O catálogo representa a promoção pelo preço atual e disponibiliza o preço original para comparação. Cupons são normalizados em maiúsculas. O percentual é arredondado ao centavo mais próximo, com empate para cima. O valor fixo fica limitado ao subtotal elegível. Quando há limite por cliente, o desconto de visitante é provisório até a identificação da conta. A etapa de carrinho consulta usos globais confirmados e pedidos da conta com pagamento aprovado. A aplicação e a sincronização entregam o desconto sem consumir usos. A avaliação de cupom inválido responde `422 cupom-invalido`. Uma segunda aplicação enquanto há cupom válido responde `409 cupom-ja-aplicado`.

Cada modalidade tem `{ codigo, nome, preco, precoCentavos, dias }`, com `dias` expressos em dias úteis. O servidor vincula a cotação ao CEP, itens, pesos, dimensões, endereço, origem, modalidades e expiração. A estimativa da página do produto é específica da sessão e do produto. A seleção exige uma cotação do carrinho atual e o mesmo destino. Cotações de outro carrinho retornam `404`. Mudança de composição, preço, endereço ou logística e expiração exigem recálculo (`409`). Estoque insuficiente retorna `409 estoque-alterado`. A API retorna `422` para modalidade, cobertura ou pacote incompatível e `503` para configuração ausente ou falha do fornecedor. Os serviços históricos de CEP, preços, prazos e rastreamento (incluindo PAC e SEDEX) ficam atrás deste contrato. A API gerencia credenciais comerciais, integração de CEP, indisponibilidade e políticas de reconsulta aos Correios. A demonstração atende CEPs específicos para preenchimento, calcula preços e prazos simulados e reconhece o cupom `MALF10`. Use `01001-000` para simular preenchimento e `99999-999` para simular falta de cobertura. [Referência institucional de serviços Correios e SRO](https://www2.correios.com.br/arquivos/RelatoriodeAdministracao/RelatoriodaAdministracao-Exercicio2014.pdf)

## Pedidos e pagamentos

| Método e recurso | Acesso | Entrada e resultado |
|---|---|---|
| GET `/pagamentos/formas` | Público | `[{ id, rotulo, maximoParcelas }]` para modalidades habilitadas. `[]` com integração indisponível |
| POST `/checkout/revisoes` | Sessão | `{ cotacaoId, codigoFrete, enderecoId?, endereco? }` → `201` com revisão persistida. Informe um endereço salvo ou um endereço completo, com CEP correspondente à cotação |
| POST `/pedidos` | Sessão | `{ resumoId }` e `Idempotency-Key` → `201 { pedido, carrinho }`. Reenvio idêntico retorna o mesmo corpo com `200` |
| GET `/pedidos` | Sessão | Página com resumos de pedidos da conta, do mais recente para o mais antigo |
| GET `/pedidos/{id}` | Sessão, titular | Detalhes históricos do pedido |
| POST `/pedidos/{id}/cancelamento` | Sessão, titular | Pedido atualizado. Repetir o cancelamento devolve o pedido já cancelado |
| GET `/pedidos/{id}/pagamento` | Sessão, titular | `{ situacao, forma, disponivel, podeIniciar, podeReconciliar, totalCentavos, provedor }`. Com integração indisponível e pedido sem provedor, retorna `{ situacao, forma, disponivel: false }` |
| POST `/pedidos/{id}/pagamento` | Sessão, titular e CSRF | Corpo vazio. Cria ou recupera a preferência e devolve o estado acima com `endereco` HTTPS |
| POST `/pedidos/{id}/pagamento/reconciliacao` | Sessão, titular e CSRF | Corpo vazio. Consulta o Mercado Pago pela referência que a API persistiu e devolve o estado registrado |
| GET `/pagamentos/retorno/{resultado}/{id}` | Público | `sucesso`, `falha` ou `pendente` → `303` ao pedido na origem configurada, que exige sessão. A API descarta os demais parâmetros |
| POST `/pagamentos/notificacoes/mercado-pago` | Protocolo configurado | IPN com `topic` e `id` ou webhook assinado. `200` após gravação do webhook assinado ou processamento do IPN, inclusive repetição. `400` em formato inválido, `401` para assinatura inválida, `503` se indisponível |
| GET `/pedidos/{id}/rastreamento` | Sessão, titular | `{ codigo, situacao?, eventos: [{ ocorridoEm, descricao, tipo?, status?, localizacao? }] }`. Código vazio antes do envio. A data e hora legadas mantêm o horário local quando o SRO não informa fuso |

O resumo de pedido contém `id`, `numero`, `criadoEm`, `cliente.nome`, `total`, `totalCentavos`, `situacao`, `situacaoPagamento`, `situacaoEnvio` e `podeCancelar`. A confirmação inclui `reservaExpiraEm`. O detalhe acrescenta endereço, itens, modalidade e prazo, subtotal, desconto, cupom, frete, rastreamento e vencimento da reserva. Valores em centavos inteiros são a fonte dos campos de apresentação em BRL. O cliente e o e-mail vêm da sessão. O histórico do titular recebe apenas o nome nas informações de contato. Os itens incluem `produtoId`, `variacaoId`, `nome`, `sku`, `precoCentavos`, `preco`, `tamanho`, `cor` e `quantidade`.

A revisão retorna `id`, `expiraEm`, itens, endereço, cupom, frete e valores. Ela vale por até 15 minutos e vence junto com a primeira dependência que expirar. A confirmação revalida versão e titularidade do carrinho, preço, estoque, cupom, endereço e cotação antes de reservar e gravar o pedido. Mudanças retornam `409` com código `revisao-expirada`, `cotacao-expirada`, `estoque-alterado`, `preco-alterado`, `carrinho-alterado`, `cupom-alterado` ou `cupom-invalido`, conforme o caso. Revisões e cotações alheias retornam `404`. O cliente recarrega os dados e pede nova revisão antes de confirmar.

A confirmação exige uma chave de 16 a 128 caracteres ASCII alfanuméricos ou `._~:-`. A chave e a solicitação são identificadas por hashes no escopo da conta e da operação. Gere a chave uma vez por tentativa e reutilize-a em caso de falha de comunicação. A mesma chave com outro `resumoId` retorna `409 idempotencia-conflito`. O registro ganha um prazo mínimo de retenção de 30 dias e permanece válido enquanto persistido.

| Etapa | Transição |
|---|---|
| Criação | Pedido `aguardando-pagamento`, pagamento `pendente`, envio `pendente` |
| Cancelamento pelo titular ou pela administração | Pedido pendente elegível → `cancelado`. Pagamento e envio passam a `cancelado` |
| Comando de expiração | Pedido não pago com reservas vencidas → `expirado`. Envio cancelado e pagamento Mercado Pago expirado |
| Aprovação autenticada dentro do prazo | Pedido `aguardando-pagamento` → `pago`, pagamento → `aprovado` |
| Aprovação após reserva liberada, duplicidade ou reversão antes da expedição | Registra o estado financeiro e encaminha o pedido para `excecao-financeira` |
| Expedição administrativa de pedido com pagamento aprovado | `pago` → `preparando` → `aguardando-envio` → `enviado` → `entregue`. Código dos Correios obrigatório ao registrar postagem. Envio → `postado` → `entregue` |

A preferência usa os valores históricos e o prazo da reserva. `404` indica pedido inexistente ou de outro titular. `422` indica campos adicionais no início ou na reconciliação. `409 pagamento-nao-permitido` indica pedido ou reserva inelegível. `409 preferencia-em-reconciliacao` indica que o resultado de criação está sendo conferido. `503` cobre configuração e respostas externas indisponíveis. Transições administrativas incompatíveis retornam `409 transicao-invalida`.

O estado de pagamento do titular pode incluir `preferenciaEmConferencia`, `preferenciaEmAnalise` ou `emRevisaoFinanceira` quando houver uma recuperação em andamento, múltiplas preferências ou uma exceção financeira. O estado financeiro pode ser `pendente`, `em-analise`, `aprovado`, `recusado`, `cancelado`, `expirado`, `estornado`, `estorno-parcial` ou `contestado`. A navegação usa uma URL hospedada pelo Mercado Pago. A demonstração continua independente, com cartão simulado e PIX e boleto sem emissão. O [procedimento do Mercado Pago](documentacao/INTEGRACOES.md#pagamentos) descreve homologação e configuração.

## Trocas e devoluções

As rotas usam o prefixo `/api/v1`. As rotas de cliente exigem sessão e titularidade. As administrativas exigem perfil administrador. Reembolso exige também a autorização financeira já configurada. Operações de escrita exigem CSRF e `Idempotency-Key` de 16 a 128 caracteres alfanuméricos, hífen ou sublinhado.

| Método e caminho | Contrato |
| --- | --- |
| `GET /pedidos/:id/pos-venda` | Pedido, motivos permitidos e itens com saldo de unidades e variações elegíveis. |
| `POST /pedidos/:id/pos-venda` | `{tipo, motivo, observacoes?, descobertoEm?, itens: [{itemPedidoId, quantidade, variacaoSubstituicaoId?}]}`. Tipo `troca` ou `devolucao`. Variação obrigatória na troca. Data `AAAA-MM-DD` obrigatória para `defeito-oculto`. Retorna 201 na criação, 200 na repetição idempotente. |
| `GET /pos-venda/pedidos-elegiveis` | Pedidos elegíveis do cliente com paginação. |
| `GET /pos-venda` | Histórico paginado do cliente. |
| `GET /pos-venda/:id` | Itens, instruções, códigos, valor previsto de reembolso, histórico e transições do cliente. |
| `POST /pos-venda/:id/cancelamento` | Cancela nas situações permitidas e retorna o detalhe atualizado. |
| `GET /administracao/pos-venda` | Paginação `pagina` e `porPagina`, filtros `busca`, `situacao`, `tipo`, `inicio` e `fim`. Retorna `{itens, pagina, porPagina, total, resumo}`. |
| `GET /administracao/pos-venda/:id` | Detalhe, trilha administrativa e ações disponíveis. |
| `POST /administracao/pos-venda/:id/movimentacoes` | `{situacao, justificativa?, instrucoes?, codigoPostagem?, codigoRastreamento?, codigoSubstituicao?, conferencia?: [{itemId, quantidadeRevenda}], reembolsoExternoId?}`. A exigência de cada campo depende da transição. Retorna o detalhe atualizado. |
| `GET /pos-venda/:id/rastreamento` e `GET /administracao/pos-venda/:id/rastreamento` | Consulta a etapa `retorno` (padrão) ou `substituicao`. |

O servidor retorna 404 para recurso inexistente ou fora do escopo do cliente, 409 para etapa incompatível, saldo insuficiente ou reutilização de chave com outro conteúdo, e 422 para dados inválidos. Consulte o [fluxo operacional](documentacao/POS-VENDA.md).

## E-mails transacionais

O cadastro confirmado enfileira boas-vindas e verificação. A recuperação com resposta pública uniforme enfileira um código para contas elegíveis. O reenvio substitui o código anterior. Os links da loja preenchem o código no formulário. O consumo ocorre por POST com ação explícita do usuário. Redefinir ou alterar a senha gera um aviso depois da atualização confirmada.

O registro do pedido enfileira a confirmação comercial inicial. A confirmação financeira é outro evento e exige pagamento aprovado com reserva consolidada. A transição confirmada para cancelado gera o aviso de cancelamento. A expedição só gera os avisos de postagem e rastreamento depois de gravar o envio como postado com um código válido. A expiração de reserva e a exceção financeira são estados comerciais próprios.

Os contratos HTTP existentes continuam representando os resultados das operações da MALF. Os e-mails são processados em segundo plano e o HTTP 202 do SendGrid registra somente aceite de submissão. Veja o [contrato do transporte e da fila](documentacao/INTEGRACOES.md#e-mails).

## Administração

O servidor exige sessão e permissões administrativas nos recursos abaixo. O front-end usa o perfil para navegação. O painel devolve indicadores globais e amostras recentes de tamanho fixo. Cada tela de listagem pede uma página de sua coleção. Os formulários e detalhes consultam o recurso diretamente por ID, inclusive quando ele estiver fora da página visível ou inativo.

`indicadores` contém `produtos`, `unidadesEstoque`, `estoqueBaixoOuEsgotado`, `unidadesVendidas`, `receita`, `pedidosAguardandoPagamento`, `pedidosPendentesEnvio`, `pagamentosDivergentes`, `pagamentosEstornados` e `pagamentosContestados`. `receita` soma o valor dos pagamentos lógicos no estado aprovado. O painel também retorna `valorBrutoConfirmadoCentavos`, `valorEstornadoCentavos`, `valorContestadoCentavos`, `saldoConfirmadoCentavos`, `cobrancasEstornadas`, `cobrancasContestadas`, `unidadesComReservaConfirmada` e `pedidosEmExcecaoFinanceira`. Os valores usam o último estado validado de cada cobrança externa e incluem cobranças distintas vinculadas a um mesmo pedido. O saldo subtrai estornos e principal em contestação do bruto confirmado, antes de tarifas e repasses. `notificacoesNaoLidas` é a contagem global. Em produtos administrativos, `unidadesVendidas` é a quantidade de unidades em pedidos com pagamento aprovado. O servidor calcula essas contagens independentemente dos filtros da tela.

Listagens administrativas usam `pagina` e `porPagina`. A busca por substring ignora maiúsculas e minúsculas. Ordene produtos por nome e categorias por rótulo. Ordene pedidos e notificações por data decrescente. Desempate por ID.

| Método e recurso | Entrada e resultado |
|---|---|
| GET `/administracao/cupons` | Página de cupons ordenada por código |
| GET `/administracao/cupons/{id}` | Detalhes do cupom, inclusive inativo |
| POST `/administracao/cupons` | `Cupom` sem ID → `201` com cupom criado |
| PUT `/administracao/cupons/{id}` | Campos editáveis de `Cupom` → cupom atualizado, inclusive alteração de `ativo` |
| GET `/administracao/painel` | `{ indicadores, notificacoesNaoLidas, vendasRecentes, notificacoesRecentes }`. Até cinco vendas com pagamento aprovado (`id`, `numero`, `cliente.nome`, `criadoEm`, `total`) e até quatro notificações, da mais recente para a mais antiga |
| GET `/administracao/produtos` | `busca` (nome ou SKU), `categoria`, `disponibilidade=disponivel\|baixo\|esgotado`, `situacao=ativo\|inativo` → página. Cada item tem `id`, `nome`, `sku`, `categoria`, `preco`, `imagem` (miniatura), `ativo`, `estoque`, `variacoes` e `unidadesVendidas`. Disponível inclui estoque baixo. Estoque baixo significa estoque total positivo com algum tamanho ou variação com até três unidades, inclusive zero |
| GET `/administracao/produtos/{id}` | Produto completo com `unidadesVendidas` |
| GET `/administracao/categorias` | Página de `Categoria` com `ativo` |
| GET `/administracao/categorias/{id}` | `Categoria` administrativa, inclusive inativa |
| GET `/administracao/pedidos` | `busca` (número, nome ou e-mail), `situacao`, `pagamento`, `divergencia=sim`, `inicio` e `fim` (`AAAA-MM-DD`, inclusivos no horário de Brasília) → página de 20 por padrão |
| GET `/administracao/pedidos/{id}` | `Pedido` com expedição e `financeiro`, que inclui forma, valor, identificador, data, detalhe do fornecedor, divergência, permissão de estorno e até 50 eventos recentes |
| GET `/administracao/expedicao` | `busca` (número, cliente ou rastreio), `situacao`, `modalidade`, `ocorrencias=sim`, `pagina` e `porPagina` → `{ itens, total, pagina, porPagina, resumo }`. O resumo conta a fila inteira por situação logística |
| POST `/administracao/pedidos/{id}/rastreamento` | Administrador com CSRF consulta os Correios, sincroniza o histórico e recebe o detalhe atualizado. Falhas de consulta preservam a última situação gravada |
| POST `/administracao/pedidos/{id}/pagamento/solicitacao-estorno` | Administrador autorizado com CSRF envia `{ pagamentoExterno, confirmar: true }`. `202` devolve `{ solicitadoEm, pagamentoExterno }`, inclusive em reenvio. A solicitação fica em auditoria e a efetivação depende de confirmação externa |
| GET `/administracao/notificacoes` | `somenteNaoLidas=true` → página de notificações |
| POST `/administracao/produtos` | Produto sem ID → produto criado |
| PUT `/administracao/produtos/{id}` | Produto com `estoqueVersao` → produto atualizado. Os clientes anteriores podem usar `estoqueOriginal` e `variacoesOriginais` para enviar a grade original |
| DELETE `/administracao/produtos/{id}` | `204`. Preservar pedidos históricos |
| GET `/administracao/produtos/{id}/estoque` | Resposta `{ estoque, reservas, variacoes, versao }`. Em grade simples, `reservas` indica as quantidades reservadas por tamanho |
| PUT `/administracao/produtos/{id}/estoque` | `{ estoque, variacoes, versao }` → estoque atualizado. Conflitos devolvem `409 estoque-alterado` |
| POST `/administracao/categorias` | `{ id, rotulo, ativo? }` → categoria criada |
| PUT `/administracao/categorias/{id}` | `{ id, rotulo, ativo? }` → categoria atualizada |
| DELETE `/administracao/categorias/{id}` | `204` ou `409` enquanto houver produtos vinculados |
| PATCH `/administracao/pedidos/{id}` | `{ situacao, rastreamento?, postadoEm? }` → pedido atualizado. `postadoEm` aceita ISO 8601 em UTC na etapa `enviado`. O padrão é a hora do registro |
| PATCH `/administracao/notificacoes/{id}` | `{ lida: true }` → `204` |
| PATCH `/administracao/notificacoes` | `{ lida: true }` → `204` |

A expedição reaproveita as etapas do pedido `pago`, `preparando`, `aguardando-envio` e `enviado`. A etapa `aguardando-envio` indica embalagem concluída. Para avançar até a postagem, o pedido precisa ter pagamento confirmado, nenhuma divergência ou solicitação de estorno em aberto, estoque confirmado e endereço e modalidade compatíveis com o pedido.

O detalhe do pedido traz `expedicao` com situação, modalidade, rastreamento e datas da entrega. O detalhe administrativo inclui o responsável pela postagem, a justificativa de bloqueio quando aplicável e o histórico. O titular recebe o último evento registrado dos Correios e pode consultar o rastreio ao vivo pela rota existente. O painel grava a sincronização solicitada pelo administrador e registra atrasos, tentativas e devoluções. O registro de postagem usa o código de um objeto já postado e aciona a fila transacional existente.

O produto administrativo e as variações aceitam `logistica` com `{ pesoGr, comprimentoCm, larguraCm, alturaCm }`. Use gramas inteiras e centímetros com até uma casa decimal. `null` limpa o conjunto. A omissão preserva o conjunto anterior. As variações sem medidas próprias herdam as do produto.

`Cupom` contém `id`, `codigo`, `percentualPontosBase` ou `descontoCentavos`, `minimoCentavos`, `iniciaEm`, `expiraEm`, `maximoUsos`, `maximoUsosPorCliente`, `ativo` e `usos`. Envie um único tipo de desconto. Use `null` para validade ou limite em aberto. As datas de entrada incluem fuso horário ISO 8601. O contador `usos` é de leitura e o código é único. A administração exige sessão e perfil atuais. Alterações exigem CSRF e geram auditoria na mesma transação.

Notificações têm `id`, `tipoDestino` (`produto` ou `pedido`), `destinoId`, `titulo`, `mensagem`, `criadoEm` e `lida`. O formulário envia `imagem` principal seguida de até cinco `imagens` adicionais em ordem. A API aceita referências HTTPS, caminhos de ativos iniciados por uma barra e data URLs de imagens estáticas JPEG, PNG ou WebP de até 1 MiB e 2048 × 2048 pixels. Os uploads são decodificados e recodificados como JPEG. O servidor retorna URLs gerenciadas e o banco guarda referências, posição e texto alternativo.

No catálogo, `disponivel` informa se há unidades livres. Quando cor e tamanho forem solicitados juntos, ambos precisam corresponder à mesma oferta. Na administração, `publicado` controla a publicação separadamente de `ativo`. O valor de `estoque` representa unidades livres para venda. Uma variação administrativa também inclui `sku`, `reservado`, `estoqueFisico` e `ativo`. Variações desativadas ficam disponíveis no painel para edição. Ações administrativas de cancelamento e devolução de estoque precisam de autorização e auditoria. Mudanças de envio e recebimento de pagamentos seguem estados distintos.

## Configuração e responsabilidades

| Variável Vue CLI | Padrão | Uso |
|---|---|---|
| `VUE_APP_SIMULACAO` | `true` no desenvolvimento e `false` no build sem configuração | Seleciona o adaptador demonstrativo, independente da API |
| `VUE_APP_BASE_API` | `/api/v1` | Base de API da MALF, relativa à origem ou HTTPS. Em desenvolvimento é possível sobrescrever em `.env.development.local` |
| `VUE_APP_TEMPO_LIMITE_API` | `10000` | Prazo de requisições em milissegundos |

Essas variáveis são públicas no bundle. O front-end apresenta estados, valida entrada para a experiência do usuário, protege a navegação, evita envios repetidos, normaliza erros e renderiza dados da API. O back-end valida todas as entradas, aplica autorização e políticas de sessão e privacidade, guarda credenciais de fornecedores, mantém os dados e determina a validade comercial das operações. Na demonstração, catálogo, categorias, pedidos e carrinho preservam a compatibilidade com o armazenamento v1. Contas criadas, endereços e cupons de demonstração duram apenas na sessão da página. Use dados fictícios.

## Recursos disponíveis nesta etapa

A verificação `GET /api/saude` retorna `200 { "estado": "ok" }`. A API implementa autenticação convencional, contas, catálogo, estoque, carrinho, cupons, endereços, cotações, revisão persistida e gerenciamento de pedidos. O Checkout Pro é opcional e permanece desativado por padrão. Google e Apple estão disponíveis mediante configuração. O módulo de pós-venda integra os pedidos entregues ao estoque, à expedição, à conciliação de pagamentos e à fila de notificações.
