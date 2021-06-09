import { criarClienteHttp } from '@/compartilhado/servicos/cliente-http'
import { criarFonteDadosLoja } from '@/compartilhado/servicos/fonte-dados-loja'
import {
  criarDadosIniciaisLoja,
  atualizarCatalogoSimulado,
} from '@/dados-simulados/loja-inicial'
import { criarServicoAutenticacao } from '@/modulos/autenticacao/servicos/autenticacao'
import { criarServicoSessaoApi } from '@/modulos/autenticacao/servicos/sessao-api'
import { criarServicoUsuarios } from '@/modulos/usuarios/servicos/usuarios'
import { criarServicoCatalogo } from '@/modulos/produtos/servicos/catalogo'
import { criarServicoCategorias } from '@/modulos/categorias/servicos/categorias'
import { criarServicoEstoque } from '@/modulos/estoque/servicos/estoque'
import { criarServicoProdutos } from '@/modulos/produtos/servicos/produtos'
import { criarServicoCarrinho } from '@/modulos/carrinho/servicos/carrinho'
import { criarServicoCarrinhoApi } from '@/modulos/carrinho/servicos/carrinho-api'
import { criarServicoPedidos } from '@/modulos/pedidos/servicos/pedidos'
import { criarServicoPedidosApi } from '@/modulos/pedidos/servicos/pedidos-api'
import { criarServicoNotificacoes } from '@/modulos/notificacoes/servicos/notificacoes'
import { criarServicoAdministracao } from '@/modulos/administracao/servicos/administracao'
import { criarServicoEnderecos } from '@/modulos/enderecos/servicos/enderecos'
import { criarServicoEntrega } from '@/modulos/frete/servicos/entrega'
import { criarServicoPagamentos } from '@/modulos/pagamentos/servicos/pagamentos'
import { criarServicoPosVenda } from '@/modulos/pos-venda/servicos/pos-venda'

export function criarServicosLoja({
  ambiente,
  armazenamento,
  gerenciadorBloqueios,
  requisitar,
  aoCarregar,
  aoExpirar,
}) {
  const http = ambiente.simulacao
    ? null
    : criarClienteHttp({ ...ambiente, requisitar, aoCarregar, aoExpirar })
  const fonteDados = http
    ? null
    : criarFonteDadosLoja(
        armazenamento,
        gerenciadorBloqueios,
        criarDadosIniciaisLoja,
        atualizarCatalogoSimulado,
      )
  const autenticacao = http
    ? criarServicoSessaoApi(http)
    : criarServicoAutenticacao(armazenamento)
  const administracao = http ? criarServicoAdministracao(http) : null
  const categorias = criarServicoCategorias(http, fonteDados)
  const produtos = http
    ? {
        salvar: administracao.salvarProduto,
        remover: administracao.removerProduto,
      }
    : criarServicoProdutos(fonteDados, autenticacao, categorias)
  const carrinho = http
    ? criarServicoCarrinhoApi(http)
    : criarServicoCarrinho(fonteDados)
  const pedidos = http
    ? criarServicoPedidosApi(http, administracao)
    : criarServicoPedidos(fonteDados, autenticacao)
  return {
    http,
    fonteDados,
    autenticacao,
    produtos,
    carrinho,
    pedidos,
    categorias,
    administracao,
    catalogo: criarServicoCatalogo(http, fonteDados),
    estoque: http ? criarServicoEstoque(http) : null,
    notificacoes: http
      ? administracao
      : criarServicoNotificacoes(fonteDados, autenticacao),
    usuarios: criarServicoUsuarios(http, autenticacao),
    enderecos: criarServicoEnderecos(http, autenticacao, armazenamento),
    fretes: criarServicoEntrega(http, fonteDados, autenticacao),
    pagamentos: criarServicoPagamentos(http, fonteDados, autenticacao),
    posVenda: http ? criarServicoPosVenda(http) : null,
  }
}
