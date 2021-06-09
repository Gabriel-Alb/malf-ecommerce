const TIPOS_EMAIL = Object.freeze({
  BOAS_VINDAS: "boas-vindas",
  VERIFICACAO: "verificacao-email",
  RECUPERACAO: "redefinicao-senha",
  SENHA_ALTERADA: "senha-alterada",
  PEDIDO: "pedido-registrado",
  PAGAMENTO: "pagamento-aprovado",
  CANCELAMENTO: "pedido-cancelado",
  EXPEDICAO: "pedido-expedido",
  RASTREAMENTO: "rastreamento-disponivel",
});

const EMAILS_POS_VENDA = Object.freeze({
  solicitada: "pos-venda-solicitada",
  aprovada: "pos-venda-aprovada",
  recusada: "pos-venda-recusada",
  "aguardando-postagem": "pos-venda-postagem",
  recebida: "pos-venda-recebida",
  reembolsada: "pos-venda-reembolsada",
  "substituicao-enviada": "pos-venda-substituicao-enviada",
  concluida: "pos-venda-concluida",
});

const SEGURANCA = "Se você não fez essa solicitação, pode ignorar esta mensagem.";
const ENTRAR = "/entrar";
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const MENSAGENS = {
  [TIPOS_EMAIL.BOAS_VINDAS]: {
    titulo: "Boas-vindas à MALF", assunto: "Boas-vindas à MALF",
    corpo: "Sua conta foi criada. Quando quiser voltar, entre para acessar seus dados e acompanhar seus pedidos.",
    botao: "Entrar na MALF", rota: ENTRAR,
  },
  [TIPOS_EMAIL.VERIFICACAO]: {
    titulo: "Verifique seu e-mail",
    corpo: "Abra a página e selecione Verificar para confirmar seu endereço. O código vale por 24 horas.",
    botao: "Abrir verificação", rota: "/verificar-email", rodape: SEGURANCA,
  },
  [TIPOS_EMAIL.RECUPERACAO]: {
    titulo: "Redefina sua senha",
    corpo: "Abra a página para escolher e salvar uma nova senha. O código vale por 30 minutos.",
    botao: "Redefinir senha", rota: "/redefinir-senha", rodape: SEGURANCA,
  },
  [TIPOS_EMAIL.SENHA_ALTERADA]: {
    titulo: "Sua senha foi alterada",
    corpo: "A senha da sua conta MALF foi atualizada. Use a nova senha na próxima vez que entrar.",
    botao: "Proteger minha conta", rota: "/recuperar-senha",
    rodape: "Se você não alterou a senha, solicite uma nova redefinição pelo botão acima.",
  },
  [TIPOS_EMAIL.PEDIDO]: {
    titulo: "Pedido registrado",
    corpo: "Recebemos seu pedido. A confirmação do pagamento será enviada em uma mensagem separada.",
    botao: "Ver meu pedido", mostrarTotal: true,
  },
  [TIPOS_EMAIL.PAGAMENTO]: {
    titulo: "Pagamento aprovado",
    corpo: "O pagamento foi confirmado. Você receberá um aviso quando seu pedido for postado.",
    botao: "Ver meu pedido", mostrarTotal: true,
  },
  [TIPOS_EMAIL.CANCELAMENTO]: {
    titulo: "Pedido cancelado",
    corpo: "O cancelamento do seu pedido foi confirmado. Você pode consultar a situação na sua conta.",
    botao: "Ver cancelamento",
  },
  [TIPOS_EMAIL.EXPEDICAO]: {
    titulo: "Seu pedido foi postado",
    corpo: "Seu pedido foi postado na transportadora. Veja o andamento na sua conta.",
    botao: "Acompanhar pedido",
  },
  [TIPOS_EMAIL.RASTREAMENTO]: {
    titulo: "Seu código de rastreamento",
    corpo: "O código já está disponível. As primeiras atualizações podem levar algum tempo para aparecer.",
    botao: "Acompanhar pedido", mostrarRastreamento: true,
  },
};

const MENSAGENS_POS_VENDA = {
  [EMAILS_POS_VENDA.solicitada]: [
    "Solicitação recebida", "Recebemos sua solicitação de troca ou devolução. Você pode acompanhar a análise na sua conta.",
  ],
  [EMAILS_POS_VENDA.aprovada]: [
    "Solicitação aprovada", "Sua solicitação foi aprovada. Confira os próximos passos na sua conta.",
  ],
  [EMAILS_POS_VENDA.recusada]: [
    "Resultado da análise", "Sua solicitação foi recusada. Consulte o motivo registrado na sua conta.",
  ],
  [EMAILS_POS_VENDA["aguardando-postagem"]]: [
    "Instruções de devolução disponíveis", "As instruções para devolver a mercadoria já estão disponíveis na sua conta.",
  ],
  [EMAILS_POS_VENDA.recebida]: [
    "Mercadoria recebida", "Recebemos sua mercadoria. A próxima atualização estará disponível na sua conta.",
  ],
  [EMAILS_POS_VENDA.reembolsada]: [
    "Reembolso confirmado", "O provedor de pagamento confirmou o reembolso. Consulte o valor e os detalhes na sua conta.",
  ],
  [EMAILS_POS_VENDA["substituicao-enviada"]]: [
    "Produto de substituição enviado", "A substituição foi postada. Acesse sua conta para consultar o rastreamento.",
  ],
  [EMAILS_POS_VENDA.concluida]: [
    "Solicitação concluída", "Sua solicitação foi concluída. O histórico continua disponível na sua conta.",
  ],
};

const ENTIDADES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapar = (valor) => String(valor).replace(/[&<>"']/g, (simbolo) => ENTIDADES[simbolo]);

function montarHtml({ titulo, saudacao, corpo, botao, url, linhas, rodape }) {
  const resumo = linhas.length ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #dedede;margin:24px 0">' +
    linhas.map(([rotulo, valor]) => '<tr><td style="padding:11px 0;border-bottom:1px solid #dedede;color:#505050;font-size:14px">' +
      escapar(rotulo) + '</td><td align="right" style="padding:11px 0 11px 12px;border-bottom:1px solid #dedede;font-size:14px;font-weight:bold;overflow-wrap:anywhere">' +
      escapar(valor) + '</td></tr>').join("") + '</table>' : "";
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(titulo)} | MALF</title></head>
<body style="margin:0;padding:0;background:#f3f3f3;color:#141414;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f3f3f3"><tr><td align="center" style="padding:24px 12px">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:600px">
<tr><td bgcolor="#141414" style="padding:20px 28px;color:#fff;font-size:32px;line-height:36px;font-weight:900;letter-spacing:-1.8px">MALF</td></tr>
<tr><td style="padding:30px 28px 32px">
<h1 style="margin:0 0 20px;font-size:30px;line-height:1.15;letter-spacing:-.7px">${escapar(titulo)}</h1>
<p style="margin:0 0 8px;font-size:16px;line-height:1.55">${escapar(saudacao)}</p>
<p style="margin:0;font-size:16px;line-height:1.55">${escapar(corpo)}</p>${resumo}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr><td bgcolor="#141414"><a href="${escapar(url)}" style="display:inline-block;padding:0 20px;mso-padding-alt:0;color:#fff;text-decoration:none;font-size:15px;font-weight:bold;line-height:48px;mso-line-height-rule:exactly;mso-text-raise:2px">${escapar(botao)}</a></td></tr></table>
</td></tr><tr><td style="padding:18px 28px;border-top:1px solid #dedede;color:#505050;font-size:13px;line-height:1.5">${escapar(rodape)}</td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}

function criarModeloEmail(origem, tipo, { destinatario, nome, id, numero, totalCentavos, rastreamento, codigo, solicitacaoId }) {
  const posVenda = MENSAGENS_POS_VENDA[tipo];
  const mensagem = posVenda
    ? { titulo: posVenda[0], corpo: posVenda[1], botao: "Ver minha solicitação" }
    : MENSAGENS[tipo];
  const { titulo, assunto = titulo + " | MALF", corpo, botao, rota, mostrarTotal, mostrarRastreamento, rodape = "Mensagem transacional da MALF." } = mensagem;
  const destino = posVenda ? "/conta/pos-venda/" + encodeURIComponent(solicitacaoId) : "/conta/pedidos/" + encodeURIComponent(id);
  const url = origem + "/#" + (rota || destino) +
    (codigo && [TIPOS_EMAIL.VERIFICACAO, TIPOS_EMAIL.RECUPERACAO].includes(tipo) ? "?codigo=" + encodeURIComponent(codigo) : "");
  const saudacao = nome ? "Olá, " + nome + "." : "Olá.";
  const linhas = [];
  if (!rota) linhas.push(["Pedido", numero]);
  if (posVenda) linhas.push(["Solicitação", solicitacaoId]);
  if (mostrarTotal) linhas.push(["Total", BRL.format(totalCentavos / 100)]);
  if (mostrarRastreamento) linhas.push(["Rastreamento", rastreamento]);
  const detalhes = linhas.map(([rotulo, valor]) => rotulo + ": " + valor).join("\n");
  const texto = ["MALF", titulo, saudacao + "\n" + corpo, detalhes, botao + "\n" + url, rodape].filter(Boolean).join("\n\n");
  return { destinatario, assunto, texto, html: montarHtml({ titulo, saudacao, corpo, botao, url, linhas, rodape }) };
}

module.exports = { criarModeloEmail, TIPOS_EMAIL, EMAILS_POS_VENDA };
