/* global process: readonly */
import Vue from 'vue'
import Vuex from 'vuex'
import { CHAVE_ARMAZENAMENTO_SESSAO } from '@/modulos/autenticacao/servicos/autenticacao'
import { CHAVE_ARMAZENAMENTO_LOJA } from '@/compartilhado/servicos/fonte-dados-loja'
import { criarModuloAutenticacao } from '@/modulos/autenticacao/estado/autenticacao'
import { criarModuloCarrinho } from '@/modulos/carrinho/estado/carrinho'
import { criarModuloNotificacoes } from '@/modulos/notificacoes/estado/notificacoes'
import { criarModuloPedidos } from '@/modulos/pedidos/estado/pedidos'
import { criarModuloProdutos } from '@/modulos/produtos/estado/produtos'
import { criarModuloUsuarios } from '@/modulos/usuarios/estado/usuarios'
import { criarModuloFretes } from '@/modulos/frete/estado/fretes'
import { criarModuloAdministracao } from '@/modulos/administracao/estado/administracao'
import { criarModuloPosVenda } from '@/modulos/pos-venda/estado/pos-venda'
import { AMBIENTE } from '../configuracao/ambiente'
import { criarServicosLoja } from '../configuracao/servicos'

Vue.use(Vuex)

const CHAVE_MUDANCA_SESSAO = 'malf-mudanca-sessao-api'
const NAVEGADOR = typeof window === 'undefined' ? null : window

function armazenamentoNavegador() {
  try {
    return NAVEGADOR && NAVEGADOR.localStorage
  } catch {
    return null
  }
}

export function criarEstadoGlobal({
  armazenamento = armazenamentoNavegador(),
  emissorEventos = NAVEGADOR,
  gerenciadorBloqueios = NAVEGADOR && NAVEGADOR.navigator.locks,
  ambiente = AMBIENTE,
  requisitar,
} = {}) {
  let carregamentoEmAndamento
  const servicos = criarServicosLoja({
    ambiente,
    armazenamento,
    gerenciadorBloqueios,
    requisitar,
    aoCarregar: (quantidade) =>
      estadoGlobal.commit('definirRequisicoes', quantidade),
    aoExpirar: () => estadoGlobal.dispatch('autenticacao/expirar'),
  })

  const estadoGlobal = new Vuex.Store({
    strict: process.env.NODE_ENV !== 'production',
    state: {
      simulacao: ambiente.simulacao,
      requisicoes: 0,
      erroCarregamentoRota: null,
    },
    modules: {
      autenticacao: criarModuloAutenticacao(servicos.autenticacao),
      carrinho: criarModuloCarrinho(servicos.carrinho),
      notificacoes: criarModuloNotificacoes(servicos.notificacoes),
      pedidos: criarModuloPedidos(servicos.pedidos),
      produtos: criarModuloProdutos(
        servicos.produtos,
        servicos.catalogo,
        servicos.categorias,
      ),
      usuarios: criarModuloUsuarios(servicos.usuarios, servicos.enderecos),
      fretes: criarModuloFretes(servicos.fretes),
      administracao: criarModuloAdministracao(servicos),
      posVenda: criarModuloPosVenda(servicos.posVenda),
    },
    mutations: {
      definirErroCarregamentoRota(estado, erro) {
        estado.erroCarregamentoRota = erro
      },
      definirRequisicoes(estado, quantidade) {
        estado.requisicoes = quantidade
      },
      definirDadosLoja(estado, dadosLoja) {
        if (!dadosLoja) return
        if (dadosLoja.produtos) estado.produtos.itens = dadosLoja.produtos
        if (dadosLoja.carrinho) estado.carrinho.linhas = dadosLoja.carrinho
        if (dadosLoja.carrinhoApi)
          estado.carrinho.dadosApi = dadosLoja.carrinhoApi
        if (dadosLoja.pedidos) estado.pedidos.itens = dadosLoja.pedidos
        if (dadosLoja.notificacoes)
          estado.notificacoes.itens = dadosLoja.notificacoes
      },
    },
    actions: {
      async inicializar({ dispatch }) {
        const sessao = dispatch('autenticacao/restaurar')
        if (!ambiente.simulacao) {
          const carrinho = sessao
            .catch(() => {})
            .then(async () => {
              const dados = await dispatch('carrinho/carregar')
              if (dados && dados.sincronizacaoPendente)
                await dispatch('autenticacao/sincronizarCarrinho')
            })
          return Promise.allSettled([sessao, carrinho])
        }
        return Promise.allSettled([
          sessao,
          dispatch('carregarDadosLoja'),
          dispatch('produtos/carregarCategorias'),
        ])
      },
      carregarDadosLoja({ commit, dispatch }, opcoes) {
        if (!servicos.fonteDados) return dispatch('produtos/carregarVitrine')
        if (carregamentoEmAndamento && !opcoes) return carregamentoEmAndamento
        const anterior = carregamentoEmAndamento
        const exibirSituacao = !opcoes || !opcoes.silencioso
        if (exibirSituacao)
          commit('produtos/definirSituacaoCarregamento', { carregando: true })
        const solicitacao = (async () => {
          if (anterior) await anterior
          try {
            commit(
              'definirDadosLoja',
              await servicos.fonteDados.carregar(opcoes),
            )
            if (exibirSituacao)
              commit('produtos/definirSituacaoCarregamento', {
                carregando: false,
              })
          } catch {
            if (exibirSituacao)
              commit('produtos/definirSituacaoCarregamento', {
                carregando: false,
                erro: 'Não foi possível carregar os dados da loja.',
              })
          }
        })()
        carregamentoEmAndamento = solicitacao
        solicitacao.finally(() => {
          if (carregamentoEmAndamento === solicitacao)
            carregamentoEmAndamento = null
        })
        return solicitacao
      },
      listarFormasPagamento() {
        return servicos.pagamentos.listarFormas()
      },
      consultarPagamento(contexto, id) {
        return servicos.pagamentos.consultar(id)
      },
      iniciarPagamento(contexto, id) {
        return servicos.pagamentos.iniciar(id)
      },
      reconciliarPagamento(contexto, id) {
        return servicos.pagamentos.reconciliar(id)
      },
      solicitarEstorno(contexto, dados) {
        return servicos.pagamentos.solicitarEstorno(dados)
      },
    },
  })

  if (emissorEventos && !ambiente.simulacao) {
    estadoGlobal.subscribeAction({
      after({ type }) {
        if (type === 'autenticacao/entrar' || type === 'autenticacao/sair') {
          try {
            if (armazenamento)
              armazenamento.setItem(CHAVE_MUDANCA_SESSAO, String(Date.now()))
          } catch {
            /* A sessão continua no servidor. */
          }
        }
      },
    })
    emissorEventos.addEventListener('storage', ({ key: chave }) => {
      if (chave !== CHAVE_MUDANCA_SESSAO) return
      servicos.http.invalidarCsrf()
      estadoGlobal.dispatch('carrinho/limpar')
      estadoGlobal
        .dispatch('autenticacao/restaurar', true)
        .then(() => estadoGlobal.dispatch('carrinho/carregar'))
        .catch(() => {})
    })
  }

  if (emissorEventos && ambiente.simulacao) {
    emissorEventos.addEventListener(
      'storage',
      ({ key: chave, newValue: novoValor }) => {
        if (chave === CHAVE_ARMAZENAMENTO_SESSAO || chave === null)
          estadoGlobal.dispatch('autenticacao/restaurar', true).catch(() => {})
        if (chave === CHAVE_ARMAZENAMENTO_LOJA || chave === null) {
          estadoGlobal.dispatch('carregarDadosLoja', {
            reiniciar: novoValor === null,
            silencioso: true,
          })
          estadoGlobal.dispatch('produtos/carregarCategorias', true)
        }
      },
    )
  }

  return estadoGlobal
}

export default criarEstadoGlobal()
