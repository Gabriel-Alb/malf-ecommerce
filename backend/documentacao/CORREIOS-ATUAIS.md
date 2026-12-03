# Correios na MALF

## Modos e configuração

- A demonstração do frontend usa dados próprios e identifica o ambiente na interface.
- O backend inicia com `CORREIOS_MODO=indisponivel`. Nesse modo, consultas que exigem o fornecedor devolvem erro de indisponibilidade.
- `CORREIOS_MODO=api` ativa o CWS. `CORREIOS_AMBIENTE` aceita `homologacao` (padrão) ou `producao`. O backend usa a origem oficial do ambiente por HTTPS e valida o certificado.
- `CORREIOS_MODO=controlado` conecta o mesmo cliente HTTP a `CORREIOS_ORIGEM_TESTE=http://127.0.0.1:PORTA`, exclusivamente em `AMBIENTE=teste`. Use um banco descartável e credenciais fictícias.

Preencha `CORREIOS_USUARIO`, `CORREIOS_CODIGO_ACESSO` e `CORREIOS_CARTAO_POSTAGEM` no servidor. Informe `CORREIOS_CODIGO_PAC` e `CORREIOS_CODIGO_SEDEX` conforme o contrato. Complete `CORREIOS_CEP_ORIGEM`, `FRETE_EMBALAGEM_PESO_GR` e `FRETE_EMBALAGEM_ESPESSURA_MM` com dados conferidos da expedição. `CORREIOS_TIMEOUT` usa milissegundos, com padrão de 3500 para a consulta completa. `FRETE_VALIDADE_COTACAO` usa segundos, com padrão de 900. [Manual do CWS](https://www.correios.com.br/atendimento/developers/manuais/correioswebservice) · [Manual da API Token](https://www.correios.com.br/atendimento/developers/manuais/manual-uso-da-api-token)

## Protocolo

O adaptador de fevereiro de 2021 mantém `CalcPrecoPrazo` e SRO XML para reprodução com fixtures. O cliente contemporâneo usa JSON e as rotas publicadas no catálogo do CWS. `/v3/api-docs` identifica a especificação OpenAPI dos módulos de Preço e Prazo. As operações nacionais usadas pela MALF ficam em `/preco/v1/nacional` e `/prazo/v1/nacional`. [OpenAPI de Preço](https://api.correios.com.br/preco/v3/api-docs) · [OpenAPI de Prazo](https://api.correios.com.br/prazo/v3/api-docs)

O backend obtém um token por cartão de postagem e o reutiliza até perto do vencimento. Consulta preço e prazo em paralelo e cruza os resultados pelo código do serviço e pelo número da requisição. Apresenta modalidades com entrega domiciliar e respostas completas. Apenas restrições de cobertura reconhecidas omitem uma modalidade. Falha de autenticação, timeout, indisponibilidade e resposta inválida têm códigos próprios, sem repassar mensagens internas do fornecedor ao cliente. [Manual de Preço](https://www.correios.com.br/atendimento/developers/manuais/manual-api-preco-1) · [Manual de Prazo](https://www.correios.com.br/atendimento/developers/manuais/manual-api-prazo)

A administração registra o código S10 da postagem para pedidos com pagamento aprovado. O cliente consulta o objeto vinculado ao seu pedido. A API Rastro dos Correios exige vínculo com o contrato do remetente. [Manual de integração para clientes com contrato](https://www.correios.com.br/atendimento/developers/arquivos/manual-para-integracao-correios-api#page=47) · [Restrição da API Rastro](https://www.correios.com.br/central-de-informacoes/boletim-aos-clientes/correios-aprimoram-ciberseguranca-para-rastreamento-de-pacotes)

## Homologação comercial

1. Confirmar contrato, habilitação de Preço, Prazo e Rastro, cartão de postagem e códigos de PAC e SEDEX na conta da MALF.
2. Conferir no CWS de homologação os formatos liberados para a conta, CEPs atendidos e restritos, embalagem, peso cúbico, tarifa, prazo e entrega domiciliar.
3. Consultar objetos vinculados ao contrato e confirmar cenários sem eventos, sem permissão e com localização. Conferir códigos já cadastrados em bases anteriores conforme o padrão S10.
4. Confirmar credenciais e configurações da infraestrutura antes de ativar a produção. Migrar a base histórica para uma plataforma com suporte antes de expô-la publicamente.
