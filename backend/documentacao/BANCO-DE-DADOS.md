# Banco de dados MALF

O esquema PostgreSQL 13 é criado por migrações transacionais versionadas. Cada entidade tem chave primária e datas `criado_em` e `atualizado_em`. Use IDs opacos no HTTP. IDs numéricos grandes do PostgreSQL são lidos como strings. A quarta migração acrescenta `usuarios.versao_sessao`, o gatilho de revogação após mudanças de senha, perfil, status ou e-mail, o índice de sessões por conta e a tabela `limites_autenticacao`. A remoção de uma referência operacional pode preservar a compra histórica por meio de campos próprios do pedido.

| Domínio | Tabelas e invariantes |
|---|---|
| Conta | `usuarios` tem e-mail normalizado único, perfil cliente/administrador e hash de senha opcional para contas federadas. `identidades_sociais` tem identidade única por emissor e sujeito, com um vínculo por provedor e conta. `tokens_usuarios` registra finalidade, hash, expiração e uso único. `enderecos` pertence à conta e valida CEP/UF. |
| Sessão e OAuth | `sessoes` guarda a sessão persistida e a expiração. A revogação apaga os dados e conserva o identificador até a expiração para impedir regravações concorrentes. `transacoes_sociais` guarda a correlação descartável por hashes de `state`, navegador e `nonce`, com validade de dez minutos e consumo sob bloqueio. A migração 20210206001500 acrescenta o contexto do vínculo e o ticket descartável do retorno Apple. |
| Catálogo e estoque | `categorias` tem ID textual. `produtos` guarda SKU, preço base, características, dimensões e versão de estoque. `imagens_produtos` ordena imagens com posição única, onde 0 representa a principal. `variacoes_produtos` controla estoque físico, estoque reservado e configuração de peso/dimensões opcional por variação. Unicidade separa grades simples e combinações de cor/tamanho. |
| Carrinho e cupons | `carrinhos` exige um titular, conta ou navegador, e limita a um carrinho ativo por titular. `itens_carrinhos` limita a uma linha por variação e guarda `preco_centavos` para detectar alterações em relação ao catálogo. `cupons` admite desconto fixo em centavos ou percentual em pontos-base, com mínimo, validade e limites global e por cliente. A migração `20210206000700` acrescenta os campos de preço e limite por cliente e indexa pedidos por cupom e conta. |
| Frete e revisão | `cotacoes_frete` vincula prazo, CEPs, opções e pacote a um carrinho/versionamento ou produto/navegador. O pacote retém parâmetros verificados no servidor, inclusive item ou variação, peso e dimensões. `revisoes_checkout` guarda versão do carrinho, valores, endereço fiscal/logístico aplicável, resumo das linhas, cotação escolhida e vencimento. |
| Pedido e estoque | `pedidos` guarda cliente, endereço, frete, descontos e total como dados congelados da compra. `itens_pedidos` guarda IDs comerciais, nome, SKU, cor, tamanho, quantidade e preço unitário mesmo quando o catálogo muda. `reservas_estoque` guarda uma reserva por item com quantidade, expiração e estado. |
| Pagamento e envio | `pagamentos` registra um pagamento lógico por pedido, valor, forma, estado e referência, independentemente da situação do pedido. `eventos_pagamentos` tem unicidade por provedor e evento, inclusive quando um evento chega antes de seu pagamento. `envios` registra uma remessa por pedido com modalidade, estado e código de rastreamento. |
| Pós-venda | A migração `20210206001600` cria `solicitacoes_pos_venda`, `itens_solicitacoes_pos_venda` e `historico_pos_venda`. O pedido e os itens históricos identificam as unidades elegíveis. As constraints registram o valor calculado, variações, conferência, estados, operações idempotentes e reembolso externo único. |
| Idempotência e administração | `idempotencias_pedidos` guarda solicitação, escopo, vínculo ao pedido e resposta original, com prazo de retenção definido pela operação. `notificacoes` aponta para um produto ou pedido. `registros_auditoria` guarda ator, ação, alvo e metadados sanitizados, preservando o evento se o ator for removido. |

A migração `20210206000800` inclui destinatário, identificação opcional, indicador principal e versão nos endereços. Preenche destinatários históricos com o nome da conta e escolhe o primeiro registro de cada titular como principal. O índice único parcial impede dois principais e as operações da API serializam a escolha bloqueando a conta. Pedidos preservam os dados copiados em JSONB.

As cotações reutilizam `cotacoes_frete`. O pacote registra peso, dimensões, composição, configuração da embalagem, assinatura e referência/versionamento do endereço quando cadastrado, sem copiar o endereço. As modalidades persistem com valores em centavos. O vínculo do carrinho identifica o titular e inclui sua versão. Estimativas de produto usam o hash da sessão e não servem para selecionar frete na sacola.

O índice parcial de carrinhos visitantes auxilia a limpeza por idade. O expurgo mantém carrinhos de conta, sessões válidas, origens de sincronização e qualquer revisão de checkout. O banco remove itens e cotações transitórios por cascata.

## Diagrama de relacionamentos

```mermaid
erDiagram
    USUARIOS ||--o{ IDENTIDADES_SOCIAIS : vincula
    USUARIOS ||--o{ TOKENS_USUARIOS : recebe
    USUARIOS ||--o{ ENDERECOS : possui
    USUARIOS o|--o{ CARRINHOS : possui
    USUARIOS o|--o{ PEDIDOS : faz
    USUARIOS o|--o{ REGISTROS_AUDITORIA : executa
    CATEGORIAS ||--o{ PRODUTOS : agrupa
    PRODUTOS ||--o{ IMAGENS_PRODUTOS : exibe
    PRODUTOS ||--o{ VARIACOES_PRODUTOS : oferece
    PRODUTOS o|--o{ COTACOES_FRETE : origina
    PRODUTOS o|--o{ ITENS_PEDIDOS : referencia
    PRODUTOS o|--o{ NOTIFICACOES : motiva
    VARIACOES_PRODUTOS ||--o{ ITENS_CARRINHOS : identifica
    VARIACOES_PRODUTOS o|--o{ ITENS_PEDIDOS : referencia
    VARIACOES_PRODUTOS ||--o{ RESERVAS_ESTOQUE : compromete
    CUPONS o|--o{ CARRINHOS : aplica
    CUPONS o|--o{ PEDIDOS : desconta
    CARRINHOS ||--o{ ITENS_CARRINHOS : contem
    CARRINHOS o|--o{ COTACOES_FRETE : origina
    CARRINHOS ||--o{ REVISOES_CHECKOUT : registra
    COTACOES_FRETE ||--o{ REVISOES_CHECKOUT : orienta
    PEDIDOS ||--o{ ITENS_PEDIDOS : contem
    PEDIDOS ||--o| PAGAMENTOS : cobra
    PEDIDOS ||--o| ENVIOS : despacha
    PEDIDOS ||--o| IDEMPOTENCIAS_PEDIDOS : identifica
    PEDIDOS o|--o{ NOTIFICACOES : motiva
    PEDIDOS ||--o{ SOLICITACOES_POS_VENDA : recebe
    SOLICITACOES_POS_VENDA ||--|{ ITENS_SOLICITACOES_POS_VENDA : inclui
    SOLICITACOES_POS_VENDA ||--o{ HISTORICO_POS_VENDA : registra
    ITENS_PEDIDOS ||--o{ ITENS_SOLICITACOES_POS_VENDA : origina
    VARIACOES_PRODUTOS o|--o{ ITENS_SOLICITACOES_POS_VENDA : substitui
    ITENS_PEDIDOS ||--o| RESERVAS_ESTOQUE : reserva
    PAGAMENTOS o|--o{ EVENTOS_PAGAMENTOS : recebe
    SESSOES {
        varchar id PK
        timestamptz expira_em
    }
    TRANSACOES_SOCIAIS {
        bigint id PK
        char estado_hash UK
        timestamptz expira_em
    }
```

A sessão do navegador pode anteceder um login e é regenerada ao autenticar. O carrinho anônimo e a transação OAuth têm correlatores próprios. Sessões autenticadas guardam o identificador e a versão da conta. A API confere a versão e o perfil atuais a cada acesso privado. Os contadores por IP e por conta usam chaves HMAC e expiram após 15 minutos. O vínculo opcional com usuário no pedido permite compra visitante e preservação do registro ao desvincular a conta.

## Decisões comerciais

- Valores financeiros usam centavos inteiros. Converta para BRL apenas na serialização do contrato. Percentuais usam pontos-base com arredondamento explícito no servidor. O banco exige `total = subtotal - desconto + frete`. As cópias JSONB preservam os dados de frete, endereço e cliente que o serviço validou. O serviço deve limitar a cópia aos dados necessários e omitir CPF no histórico de clientes.
- O estoque simples vira linhas de tamanho sem cor no banco. Na API elas geram o mapa `estoque`. Variantes com cor geram `variacoes[]` e deixam o mapa vazio. Ao mudar a modalidade do catálogo, a operação deve garantir que exista apenas uma grade ativa por produto. A disponibilidade considera `estoque - reservado`. Registre as dimensões da variação ou herde o conjunto completo do produto.
- A criação de pedido deve conferir o titular, o CEP, a validade e a versão da revisão e da cotação. Bloqueie o carrinho e as variações ordenadas por ID, recalcule os valores, registre ou consuma o cupom, crie o pedido e as reservas e finalize o carrinho na mesma transação. Atualize `reservado` e as reservas juntas. Confirmação e expiração devem bloquear a mesma variação e reserva para confirmar ou liberar uma única vez. Chamadas a fornecedores ficam fora da transação.
- Grave a chave de idempotência com o escopo estável e o hash de uma representação canônica da solicitação. Grave o pedido e a resposta contratual minimizada atomicamente. Se houver colisão, reverta a transação concorrente e consulte o resultado já gravado. Reenvio idêntico devolve a resposta original. A mesma chave com outro conteúdo devolve `409`. Defina retenção compatível com reenvios.
- Eventos de pagamento têm chave única por provedor. O recebimento registra identificadores mínimos. A aplicação do estado autenticado grava uma revisão financeira deduplicada na mesma transação da alteração. Revisões antigas ficam no histórico sem regredir o estado.
- Exclusão comercial do produto desativa a oferta e preserva linhas pendentes, snapshots e referências de auditoria. Listagens aplicam paginação estável por data, nome ou preço com desempate por ID. Os índices cobrem chaves estrangeiras, catálogo ativo, pedidos recentes e buscas por estado ou expiração. A busca textual administrativa pode começar com `ILIKE` parametrizado e receber índice especializado quando houver volume medido.

As migrações de catálogo acrescentam `categorias.ativo`, `produtos.publicado`, `produtos.excluido_em` e `variacoes_produtos.retirada_em`, com restrições coerentes de estado. O índice de categorias garante a unicidade do rótulo normalizado. Um índice de endereço localiza as referências às imagens. A migração de comparação Unicode pressupõe PostgreSQL em UTF-8.

O serviço bloqueia primeiro o produto e depois suas variações por ID. As atualizações de grade conferem a versão ou a grade original dentro da transação. O operador informa o saldo livre e o servidor soma as reservas atuais para calcular o físico. A retirada desativa a linha e preserva seu ID. Uma linha com reserva ativa precisa ser liberada antes da retirada. O fluxo de pedidos atualiza as reservas e a versão de estoque na mesma transação e respeita a ordem de bloqueio do catálogo.

A semente de demonstração inclui a categoria Camisetas e as duas camisetas com imagens e números existentes no front-end. As rotinas de reversão de migração destinam-se a uma operação planejada, com backup e confirmação do banco.

### Checkout e ciclo das reservas

A migração `20210206000900` acrescenta à revisão o cupom, a opção de frete e o total em centavos. Permite forma de pagamento nula na revisão, no pedido e no pagamento, acrescenta `expirado` à situação do pedido e cria um índice parcial para compromissos de cupom. As revisões existentes que antecederam os novos snapshots exigem nova revisão. Reverter a migração exige tratar os registros com os novos estados ou com forma nula antes do rollback.

O carrinho vincula a revisão à conta, e a revisão retém a versão do carrinho, as linhas, os preços e a disponibilidade observada. A criação bloqueia a conta, verifica a sessão, confere a chave de idempotência e bloqueia endereço, carrinho, categorias, produtos, variações e cupom quando aplicáveis. Categorias, produtos e variações são bloqueados por identificador em seus respectivos conjuntos. A transação grava pedido, itens, pagamento pendente e envio, incrementa `reservado` e a versão de estoque, consome a revisão, remove as linhas compradas e grava a resposta da confirmação. O estoque físico permanece igual. O registro de idempotência retém um resumo sem endereço ou dados de contato.

Cada item tem uma reserva de quantidade e prazo. Cancelamento e expiração bloqueiam pedido, pagamento, envio, produtos, variações, reservas e cupom, nessa ordem. Liberam apenas reservas ativas e registram o estado terminal e a auditoria na mesma transação. A expiração exige pedido aguardando pagamento, envio pendente, ausência de recebimento confirmado e o vencimento das reservas. Preferências Mercado Pago ativas e pagamentos em análise seguem esse prazo. Chamadas aos fornecedores ocorrem antes de abrir a transação de confirmação.

O uso global considera `cupons.usos` mais pedidos aguardando pagamento. O limite por cliente soma esses compromissos e os usos consolidados da conta, inclusive após reversão financeira. Pedidos legados sem provedor com pagamento aprovado continuam contabilizados. A linha do cupom é bloqueada ao avaliar, consolidar ou liberar o compromisso.

### Integração financeira

A migração `20210206001000` reaproveita `pedidos`, `pagamentos` e `eventos_pagamentos`. O pagamento lógico tem uma referência externa opaca, preferência e URL de checkout com data-limite, identificador externo único da cobrança efetivada ou corrente, timestamps, motivo, divergência e marca de consolidação de cupom. `eventos_pagamentos.dados` contém apenas campos financeiros selecionados, com índices para itens pendentes de processamento e pagamentos do Mercado Pago. As migrações anteriores permanecem no histórico. O rollback do novo esquema exige tratamento prévio de registros que usam os novos estados.

A confirmação bloqueia pedido, pagamento e envio, depois produtos e variações por ID, reservas por ID e cupom. Com reserva ativa e válida, reduz o físico e o reservado pelo mesmo número, atualiza a versão de estoque, encerra a reserva, consolida o cupom e registra `pago` e a auditoria. O saldo livre permanece igual nessa transação. Aprovação após o prazo ou duplicidade comprovada gera exceção financeira. Pedidos já postados preservam a situação logística. Estorno e contestação preservam estoque e cupom, com reposição subordinada à devolução logística.

## Fila de e-mails transacionais

A migração `20210206001100` cria `fila_emails`. A chave única identifica a finalidade e o evento de negócio. Uma transação PostgreSQL grava o evento e a mudança correspondente juntos. O processador usa `FOR UPDATE SKIP LOCKED` para reservar mensagens, libera o bloqueio antes da chamada externa e registra o resultado local. O estado final preserva os metadados de deduplicação e descarta o conteúdo. O campo `expira_em` limita o envio à validade do código ou a sete dias para os avisos sem código.
