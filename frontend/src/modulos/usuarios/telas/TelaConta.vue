<template>
  <section class="recipiente pt-8 pb-14">
    <h1 class="titulo-pagina">Minha conta</h1>
    <p v-if="carregando" class="mt-4" role="status">Carregando sua conta…</p>
    <p v-if="erro" class="mt-4 text-sm" role="alert">
      {{ erro }}
      <button type="button" class="link-textual" :disabled="carregando || enviando" @click="carregar">Tentar
        novamente</button>
    </p>
    <p v-if="mensagem" class="mt-4" role="status">{{ mensagem }}</p>
    <div v-if="perfil" class="mt-6 grid gap-8 lg:grid-cols-2">
      <section>
        <h2 class="mb-3 text-lg font-medium">Dados pessoais</h2>
        <p class="mb-1 text-sm">{{ perfil.email }}</p>
        <p class="mb-3 text-sm texto-suave">Conta ativa · {{ perfil.emailVerificado ? 'E-mail verificado' : 'E-mail pendente de verificação' }}</p>
        <form class="flex flex-wrap items-end gap-3" @submit.prevent="salvar">
          <label class="text-sm">Nome
            <input v-model.trim="nome" maxlength="100" required autocomplete="name" class="campo-formulario block" />
          </label>
          <button type="submit" class="botao botao--compacto"
            :disabled="enviando || !nome || nome === perfil.nome">Salvar nome</button>
        </form>
        <div v-if="perfil.emailVerificado === false" class="mt-4 text-sm">
          <button type="button" class="link-textual mr-3" :disabled="enviando" @click="reenviar">Enviar verificação de
            e-mail</button>
          <router-link :to="{ name: 'verificar-email' }" class="link-textual">Informar código</router-link>
        </div>
        <form v-if="!soAcessoSocial" class="mt-6 max-w-sm space-y-3" @submit.prevent="alterarSenha">
          <h3 class="text-base font-medium">Alterar senha</h3>
          <label class="block text-sm">Senha atual
            <input v-model="senhas.senhaAtual" type="password" autocomplete="current-password" required
              class="campo-formulario block w-full" />
          </label>
          <label class="block text-sm">Nova senha
            <input v-model="senhas.senha" type="password" autocomplete="new-password" required minlength="8"
              maxlength="72" class="campo-formulario block w-full" />
          </label>
          <label class="block text-sm">Confirmar nova senha
            <input v-model="senhas.confirmacaoSenha" type="password" autocomplete="new-password" required minlength="8"
              maxlength="72" class="campo-formulario block w-full" />
          </label>
          <button type="submit" class="botao botao--compacto" :disabled="enviando">Alterar senha</button>
        </form>
        <ContasVinculadas v-if="!simulacao && perfil.perfil === 'cliente'" :key="perfil.id"
          @carregadas="soAcessoSocial = $event.vinculados.length > 0 && !$event.podeVincular" />
        <p v-if="avisoSessao" class="mt-4" role="status">
          {{ avisoSessao }}
          <button type="button" class="link-textual" :disabled="enviando" @click="sincronizar">Sincronizar
            carrinho</button>
        </p>
      </section>
      <div>
        <EnderecosConta :nome="perfil.nome" />
        <section class="mt-8">
          <div class="mb-3 flex flex-wrap items-center gap-3 justify-between">
            <h2 class="text-lg font-medium">Meus pedidos</h2>
            <router-link v-if="!simulacao" :to="{ name: 'meu-pos-venda' }" class="link-textual text-sm">
              Trocas e devoluções
            </router-link>
          </div>
          <p v-if="carregandoPedidos" class="text-sm" role="status">Carregando pedidos…</p>
          <p v-if="erroPedidos" class="text-sm" role="alert">{{ erroPedidos }}
            <button type="button" class="link-textual" @click="carregarPedidos(paginaPedidos)">Tentar novamente</button>
          </p>
          <p v-else-if="!pedidos.length && !carregandoPedidos">Você ainda não tem pedidos nesta conta.</p>
          <article v-for="pedido in pedidos" :key="pedido.id" class="py-3 border-0 border-t border-solid borda-suave">
            <h3 class="mb-2 font-medium">{{ pedido.numero }} · {{ formatarPreco(pedido.total) }}</h3>
            <p class="mb-1 text-sm texto-suave">{{ formatarDataAdministrativa(pedido.criadoEm) }}</p>
            <div class="flex flex-wrap items-center text-sm">
              <span class="mr-3 mb-1">Pedido ·
                <IndicadorSituacao :situacao="pedido.situacao" />
              </span>
              <span class="mr-3 mb-1">Pagamento ·
                <IndicadorSituacao :situacao="pedido.situacaoPagamento" pagamento />
              </span>
              <button v-if="simulacao" type="button" class="link-textual mb-1" :disabled="enviando"
                @click="acompanhar(pedido.id)">Acompanhar {{ pedido.numero }}</button>
              <router-link v-else class="link-textual mb-1" :to="{ name: 'meu-pedido', params: { id: pedido.id } }">
                Ver pedido {{ pedido.numero }}
              </router-link>
            </div>
            <div v-if="acompanhamento && acompanhamento.id === pedido.id" class="mt-2 text-sm" role="status">
              <p v-if="acompanhamento.pagamento">Pagamento {{ acompanhamento.pagamento.situacao }}.</p>
              <p v-else>Não foi possível consultar o pagamento.</p>
              <a v-if="enderecoPagamento" :href="enderecoPagamento" referrerpolicy="no-referrer"
                class="link-textual">Continuar para o pagamento</a>
              <template v-if="acompanhamento.frete">
                <p v-if="acompanhamento.frete.codigo">Rastreamento dos Correios · {{ acompanhamento.frete.codigo }}</p>
                <p v-else>O código de rastreamento ainda não está disponível.</p>
                <ul v-if="acompanhamento.frete.eventos.length" class="mt-2">
                  <li v-for="(evento, indice) in acompanhamento.frete.eventos" :key="indice">
                    <time v-if="evento.ocorridoEm" :datetime="evento.ocorridoEm">{{
                      formatarDataAdministrativa(evento.ocorridoEm, true) }}</time>
                    {{ evento.ocorridoEm ? ' · ' : '' }}{{ evento.descricao }}<span v-if="evento.localizacao"> · {{
                      evento.localizacao }}</span>
                  </li>
                </ul>
              </template>
              <p v-else>Não foi possível consultar o rastreamento dos Correios.</p>
            </div>
          </article>
          <nav v-if="!simulacao && totalPedidos > 20" aria-label="Páginas de pedidos"
            class="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <button type="button" class="link-textual" :disabled="carregandoPedidos || paginaPedidos <= 1"
              @click="carregarPedidos(paginaPedidos - 1)">Anterior</button>
            <span>Página {{ paginaPedidos }} de {{ Math.ceil(totalPedidos / 20) }}</span>
            <button type="button" class="link-textual"
              :disabled="carregandoPedidos || paginaPedidos * 20 >= totalPedidos"
              @click="carregarPedidos(paginaPedidos + 1)">Próxima</button>
          </nav>
        </section>
      </div>
    </div>
  </section>
</template>

<script>
import ContasVinculadas from '@/modulos/autenticacao/componentes/ContasVinculadas.vue'
import EnderecosConta from '@/modulos/enderecos/componentes/EnderecosConta.vue'
import IndicadorSituacao from '@/modulos/pedidos/componentes/IndicadorSituacao.vue'
import { formatarPreco, formatarDataAdministrativa } from '@/compartilhado/utilitarios/formatacao'
import { enderecoPagamentoSeguro } from '@/compartilhado/utilitarios/endereco-seguro'

export default {
  name: 'TelaConta',
  components: { IndicadorSituacao, EnderecosConta, ContasVinculadas },
  data() {
    return {
      nome: '', carregando: false, erro: '', mensagem: '', erroPedidos: '', enviando: false, acompanhamento: null,
      carregandoPedidos: false, paginaPedidos: 1, totalPedidos: 0,
      soAcessoSocial: false,
      senhas: { senhaAtual: '', senha: '', confirmacaoSenha: '' },
    }
  },
  computed: {
    perfil() { return this.$store.state.usuarios.perfil },
    pedidos() { return this.$store.state.pedidos.meus },
    simulacao() { return this.$store.state.simulacao },
    avisoSessao() { return this.$store.state.autenticacao.aviso },
    enderecoPagamento() {
      const pagamento = this.acompanhamento && this.acompanhamento.pagamento
      return enderecoPagamentoSeguro(pagamento && pagamento.endereco)
    },
  },
  created() { this.carregar() },
  methods: {
    formatarPreco,
    formatarDataAdministrativa,
    async carregar() {
      this.carregando = true
      this.erro = ''
      try {
        const pedidos = this.carregarPedidos(this.paginaPedidos)
        const perfil = await this.$store.dispatch('usuarios/consultar')
        this.nome = perfil ? perfil.nome : ''
        await pedidos
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.carregando = false
      }
    },
    async carregarPedidos(pagina) {
      if (this.carregandoPedidos) return
      this.carregandoPedidos = true
      this.erroPedidos = ''
      try {
        const resultado = await this.$store.dispatch('pedidos/listarMeus', pagina)
        this.paginaPedidos = pagina
        this.totalPedidos = Array.isArray(resultado) ? resultado.length : resultado.total
      } catch (erro) {
        this.erroPedidos = erro.message
      } finally {
        this.carregandoPedidos = false
      }
    },
    async executar(operacao) {
      if (this.enviando) return
      this.enviando = true
      this.erro = ''
      this.mensagem = ''
      try {
        await operacao()
      } catch (erro) {
        this.erro = erro.message
      } finally {
        this.enviando = false
      }
    },
    salvar() {
      return this.executar(async () => {
        await this.$store.dispatch('usuarios/atualizar', { nome: this.nome })
        this.mensagem = 'Dados atualizados.'
      })
    },
    alterarSenha() {
      return this.executar(async () => {
        if (this.senhas.senha !== this.senhas.confirmacaoSenha) throw new Error('As senhas devem ser iguais.')
        await this.$store.dispatch('usuarios/alterarSenha', { ...this.senhas })
        this.senhas = { senhaAtual: '', senha: '', confirmacaoSenha: '' }
      })
    },
    reenviar() {
      return this.executar(async () => {
        const resposta = await this.$store.dispatch('autenticacao/reenviarVerificacao')
        this.mensagem = resposta && resposta.mensagem || 'Solicitação recebida. Confira se há um link de verificação no seu e-mail.'
      })
    },
    sincronizar() { return this.executar(() => this.$store.dispatch('autenticacao/sincronizarCarrinho')) },
    acompanhar(id) {
      return this.executar(async () => {
        const [frete, pagamento] = await Promise.allSettled([
          this.$store.dispatch('fretes/rastrear', id),
          this.$store.dispatch('consultarPagamento', id),
        ])
        this.acompanhamento = {
          id,
          frete: frete.status === 'fulfilled' ? frete.value : null,
          pagamento: pagamento.status === 'fulfilled' ? pagamento.value : null,
        }
      })
    },
  },
}
</script>
