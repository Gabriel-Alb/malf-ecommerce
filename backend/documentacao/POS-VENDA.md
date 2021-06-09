# Trocas e devoluções

No modo API, o cliente encontra **Trocas e devoluções** em **Minha conta** e pode abrir uma solicitação no detalhe do pedido. A área administrativa tem lista, busca por pedido, cliente ou solicitação, filtros e trilha de movimentações. O modo demonstrativo mantém os pedidos atuais. A rota de pós-venda informa que o recurso precisa da API.

## Motivos e prazos

| Motivo | Critério do fluxo |
| --- | --- |
| Direito de arrependimento | Devolução em até sete dias corridos contados do recebimento confirmado. O fluxo permite solicitar o estorno após aprovação e registrar a volta da mercadoria posteriormente. |
| Defeito aparente | Troca ou devolução encaminhada para análise, em até 90 dias da entrega para o catálogo de bens duráveis da MALF. |
| Defeito oculto | Troca ou devolução encaminhada para análise, em até 90 dias da data informada de descoberta. A data precisa ser coerente com entrega e solicitação. |
| Troca comercial | Disponível apenas quando a MALF definir e publicar o prazo. Configure `POS_VENDA_TROCA_COMERCIAL_DIAS` entre 1 e 365. O padrão é 0. |

A abertura automatizada exige entrega confirmada e aceita solicitações integrais e parciais. Encaminhe por atendimento os pedidos pagos antes da entrega, pedidos antigos sem data comprovada e exceções de garantia. O atendimento deve registrar a data do primeiro contato e analisar os direitos preservados pelo CDC, inclusive interrupção da contagem, saneamento do vício e casos de solução imediata. O fluxo do cliente apresenta opções. A aprovação administrativa formaliza o encaminhamento. [Código de Defesa do Consumidor, arts. 18, 26 e 49](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm)

## Operação administrativa

1. Abra a solicitação, coloque-a em análise e justifique aprovação ou recusa. O cliente pode cancelar enquanto a solicitação estiver aberta ou em análise.
2. Ao liberar a postagem, registre as instruções. Quando houver contrato, gere a autorização reversa no canal dos Correios e registre o código recebido. Os códigos de rastreio são conferidos no formato dos Correios e podem ser consultados pela integração configurada. É possível confirmar o recebimento manualmente quando o rastreio automatizado estiver indisponível.
3. Confirme o recebimento e inicie a conferência. Informe quantas unidades de cada item voltam ao estoque de venda. Para mercadoria avariada, informe zero ou apenas as unidades aptas. A trilha registra o restante como indisponível para revenda.
4. Para troca, a aprovação reserva unidades da variação escolhida do mesmo produto. O cancelamento nas situações autorizadas solta a reserva. Registre o rastreio ao enviar a substituição. O envio consome a reserva e o estoque. Conclua após acompanhamento.
5. Para devolução, solicite o estorno e siga o fluxo do [Mercado Pago](INTEGRACOES.md). O painel indica o valor a processar. O responsável financeiro informa o ID do estorno após executá-lo no provedor. A confirmação consulta a cobrança e o reembolso pelo acesso autenticado e vincula o ID uma única vez. Pagamentos divergentes ou contestados exigem conciliação antes de seguir.

## Estoque, reembolso e trilha

- O pedido original mantém o snapshot de produto, quantidade, cupom, subtotal e frete. Solicitações em curso ou concluídas consomem as unidades já solicitadas. Recusas e cancelamentos autorizados liberam o saldo. A abertura e as movimentações usam transação, bloqueios e chave de idempotência.
- O backend divide o desconto e, nos motivos legais, o frete original em centavos proporcionalmente. Os restos de divisão têm alocação determinística, inclusive entre devoluções parciais. Uma devolução integral considera o saldo pago. O reembolso efetivo fica limitado à cobrança conciliada. A MALF deve homologar com seu responsável jurídico o critério para frete parcial e situações excepcionais.
- O histórico registra ator, hora, estado anterior e novo estado. A conferência registra a destinação de cada item. Os oito eventos notificáveis usam a mesma transação da operação e a fila existente. O cliente recebe instruções e dados sensíveis no detalhe autenticado.

## Homologação operacional

Valide a conta do Mercado Pago, a autorização do responsável financeiro e a conciliação de reembolsos em uma cobrança de homologação. Avalie automação comercial antes de substituir o processamento manual. Habilite a logística reversa com os Correios se ela estiver prevista em contrato, teste etiquetas, códigos e acompanhamento em seu ambiente e documente o endereço de devolução. Confirme os remetentes e a entrega do SendGrid. Publique a política de troca comercial antes de habilitá-la.
