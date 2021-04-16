# Correios na MALF

## Habilitação comercial

1. Confirme o contrato ativo a faturar, a conta PJ do Meu Correios vinculada e o cartão de postagem ativo e vigente. Consulte os serviços habilitados no cartão para identificar os códigos de PAC e SEDEX aplicáveis. [Manual do Meu Contrato](https://www.correios.com.br/atendimento/developers/manuais/manual-api-meu-contrato)
2. Confirme com o atendimento comercial a habilitação de Preço (38202), Prazo (38210, conforme o manual) e o acesso à API Rastro (87) para objetos do contrato remetente. Verifique a disponibilidade das três APIs no CWS da conta. [Manual de Preço](https://www.correios.com.br/atendimento/developers/manuais/manual-api-preco-1) · [Manual de Prazo](https://www.correios.com.br/atendimento/developers/manuais/manual-api-prazo) · [Restrição da API Rastro](https://www.correios.com.br/central-de-informacoes/boletim-aos-clientes/correios-aprimoram-ciberseguranca-para-rastreamento-de-pacotes)
3. Obtenha acesso às APIs em produção com as permissões comerciais e solicite o acesso de homologação. Gere o código de acesso da conta de cada ambiente no menu **Gestão de acesso a APIs** do CWS. [Manual do CWS](https://www.correios.com.br/atendimento/developers/manuais/correioswebservice) · [Manual da API Token](https://www.correios.com.br/atendimento/developers/manuais/manual-uso-da-api-token)

O manual de Prazo informa o habilitador 38210. A especificação OpenAPI de produção classifica o acesso como restrito por contrato e indica que o módulo dispensa o cadastro de serviço. Confirme com os Correios qual exigência se aplica à conta da MALF. [Manual de Prazo](https://www.correios.com.br/atendimento/developers/manuais/manual-api-prazo) · [OpenAPI de Prazo](https://api.correios.com.br/prazo/v3/api-docs)

## Configuração do servidor

O backend inicia com `CORREIOS_MODO=indisponivel`. Para usar o CWS, configure `CORREIOS_MODO=api` e escolha `CORREIOS_AMBIENTE=homologacao` (padrão) ou `producao`. Esses ambientes usam, respectivamente, `https://apihom.correios.com.br` e `https://api.correios.com.br`, com validação de certificado HTTPS. Use banco, configuração e credenciais próprios em cada ambiente.

| Variável | Valor |
| --- | --- |
| `CORREIOS_USUARIO` | Identificador da conta PJ no Meu Correios do ambiente |
| `CORREIOS_CODIGO_ACESSO` | Código de acesso gerado no CWS para a conta |
| `CORREIOS_CARTAO_POSTAGEM` | Número do cartão ativo, incluindo zeros à esquerda |
| `CORREIOS_CONTRATO` e `CORREIOS_DR` | Campos opcionais na autenticação por cartão. Preço usa a DR quando configurada e inclui o número do contrato quando ambos estão configurados. |
| `CORREIOS_CODIGO_PAC` e `CORREIOS_CODIGO_SEDEX` | Códigos de cinco dígitos distintos e habilitados no cartão |
| `CORREIOS_CEP_ORIGEM` | CEP de expedição da operação do contrato |
| `FRETE_EMBALAGEM_PESO_GR` e `FRETE_EMBALAGEM_ESPESSURA_MM` | Peso e espessura da embalagem usada pela MALF |
| `CORREIOS_TIMEOUT` | Limite da consulta completa em milissegundos. Padrão 3500, intervalo de 1 a 15000 |
| `FRETE_VALIDADE_COTACAO` | Validade em segundos. Padrão 900, intervalo de 1 a 3600 |

Injete os valores pelo ambiente do processo ou pelo `.env` local ignorado pelo Git. Restrinja o acesso aos segredos e registre na homologação apenas o ambiente, a operação, o código de erro e os resultados necessários. Mantenha cabeçalhos de autorização, tokens, credenciais, respostas brutas e dados de clientes fora dos logs. Use `CORREIOS_MODO=controlado` somente em `AMBIENTE=teste`, com `CORREIOS_ORIGEM_TESTE=http://127.0.0.1:PORTA`, credenciais fictícias e banco descartável. A demonstração do frontend usa dados próprios.

## Cotação e rastreamento

A API atual usa JSON por HTTPS. A autenticação usa Basic em `POST /token/v1/autentica/cartaopostagem` e as consultas usam Bearer. O backend reaproveita o token em memória até perto do vencimento, respeita o fuso informado e pode renovar uma vez após HTTP 401 dentro do mesmo limite de tempo. HTTP 403 e 429 encerram a tentativa. Os erros entregues pela MALF têm códigos controlados.

Preço e Prazo são consultados em paralelo com `POST /preco/v1/nacional` e `POST /prazo/v1/nacional`. As rotas `/v3/api-docs` publicam a especificação OpenAPI. A cotação envia CEPs com oito dígitos e, para Preço, pacote tipo 2 com peso em gramas e dimensões em centímetros. A MALF cruza código de serviço e número de requisição, usa `pcFinal` em centavos e `prazoEntrega` em dias úteis a partir da postagem. Retorna opções com cobertura e entrega domiciliar. Para lotes parciais, cada serviço solicitado precisa estar identificado na resposta. [OpenAPI de Preço](https://api.correios.com.br/preco/v3/api-docs) · [OpenAPI de Prazo](https://api.correios.com.br/prazo/v3/api-docs)

A regra da MALF usa um único pacote, com o peso dos itens e da embalagem, dimensões mínimas de 16 × 11 × 2 cm e teto de 30 kg, 100 cm por lado e 200 cm na soma. Confira a embalagem real, o peso cúbico, as regras do contrato, adicionais e restrições de rota antes de liberar a operação. O valor e o prazo ficam gravados na cotação. A revisão e a confirmação usam essa mesma opção enquanto a cotação é válida e as condições de entrega permanecem iguais. [Formatos, dimensões e peso dos Correios](https://www.correios.com.br/enviar/encomendas/nacional)

A administração registra o código S10 de uma postagem existente em pedido com pagamento aprovado. O cliente consulta somente o objeto vinculado ao seu pedido. O backend usa `GET /srorastro/v1/objetos/{codigoObjeto}?resultado=T`, com acesso restrito pelo fornecedor ao contrato do remetente. O adaptador XML de fevereiro de 2021 permanece disponível para reprodução dos testes históricos. [Manual de integração da API Rastro](https://www.correios.com.br/atendimento/developers/arquivos/manual-para-integracao-correios-api#page=47)

## Validação comercial pendente

Com o acesso da MALF configurado, valide no CWS de homologação e no fluxo da loja:

1. Compare o preço contratual e o prazo de PAC e SEDEX para trechos atendidos, parciais e restritos. Use CEPs de teste, pacotes representativos e casos de peso cúbico. Confirme os limites e adicionais aplicáveis com a área comercial.
2. Confira se modalidade, preço em centavos e prazo coincidem na cotação, revisão e pedido de teste. Verifique nova cotação após vencimento ou mudança de endereço ou composição.
3. Consulte códigos S10 previamente disponibilizados e vinculados ao contrato. Confira a exibição dos eventos e os casos de objeto ausente, sem eventos e sem permissão.
4. Registre o aceite comercial antes de ativar a configuração de produção e faça somente consultas com os dados e permissões desse ambiente. A validação aqui descrita dispensa pré-postagem, emissão de etiqueta, postagem e cobrança.

A validação local usa Node.js 14.15.4, PostgreSQL 13.1 e respostas controladas. A autorização da conta, os serviços ativos, os preços negociados e a conectividade HTTPS com a infraestrutura comercial da MALF dependem do teste autenticado. A stack histórica exige revisão de segurança antes de exposição pública.
