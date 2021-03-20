<template>
  <section class="recipiente pt-6 pb-14 sm:pt-8 sm:pb-16">
    <div v-if="pedido" class="mx-auto max-w-xl py-12 text-center sm:py-20">
      <h1 ref="confirmacao" tabindex="-1" class="titulo-pagina">{{ simulacao ? "Pedido simulado concluído" : "Pedido registrado" }}</h1>
      <p class="mt-3 text-sm texto-suave break-words">Pedido {{ pedido.numero }} · {{ simulacao ? "Pagamento " +
        pedido.situacaoPagamento : "Aguardando pagamento" }}.</p>
      <PagamentoPedido v-if="!simulacao" :id="String(pedido.id)" :total="pedido.total" />
      <p v-if="simulacao" class="mt-2 text-sm texto-suave">Simulação concluída sem cobrança.</p>
      <p v-if="avisoEndereco" role="status">{{ avisoEndereco }}</p>
      <a v-if="simulacao && enderecoPagamento" :href="enderecoPagamento" referrerpolicy="no-referrer"
        class="botao mt-4">Continuar para o pagamento</a>
      <router-link v-if="sessao" :to="simulacao ? { name: 'conta' } : { name: 'meu-pedido', params: { id: pedido.id } }"
        class="link-textual mx-3">Acompanhar pedidos</router-link>
      <router-link :to="{ name: 'produtos' }" class="botao mt-7">Voltar ao catálogo</router-link>
    </div>

    <p v-else-if="carregandoCatalogo" class="mx-auto max-w-xl py-12 text-center text-sm texto-suave" role="status">
      Carregando carrinho…</p>
    <div v-else-if="erroCatalogo" class="mx-auto max-w-xl py-12 text-center text-sm">
      <p role="alert">{{ erroCatalogo }}</p>
      <button type="button" class="botao botao--contorno botao--compacto mt-3" @click="recarregarCatalogo">Tentar
        novamente</button>
    </div>
    <div v-else-if="!itensCarrinho.length && !registrandoPedido" class="mx-auto max-w-xl py-12 text-center sm:py-20">
      <h1 class="titulo-pagina">Seu carrinho está vazio</h1>
      <router-link :to="{ name: 'produtos' }" class="botao mt-7">Ver produtos</router-link>
    </div>

    <div v-else class="conteudo-estreito mx-auto">
      <router-link :to="{ name: 'carrinho' }" class="link-textual">
        <IconeSeta class="seta-voltar-finalizacao" />
        <span>Voltar ao carrinho</span>
      </router-link>
      <h1 class="titulo-pagina mt-5 sm:mt-6">Finalizar compra</h1>
      <p v-if="!simulacao && sessao" class="mt-2 text-sm texto-suave">{{ sessao.nome }} · {{ sessao.email }}</p>

      <form ref="finalizacao" class="mt-6 grid items-start gap-8 lg:grid-cols-5 lg:gap-10" novalidate autocomplete="off"
        @submit.prevent="concluirPedido">
        <fieldset :disabled="registrandoPedido || salvandoEndereco || alterandoCupom"
          class="m-0 p-0 border-0 min-w-0 space-y-6 lg:col-span-3">
          <section v-for="secao in secoes" :key="secao.id" :aria-labelledby="'finalizacao-' + secao.id"
            class="pt-4 border-0 border-t border-solid borda-suave">
            <h2 :id="'finalizacao-' + secao.id" class="mb-4 text-lg font-medium">{{ secao.titulo }}</h2>

            <div v-if="secao.id === 'entrega' && sessao" class="mb-4">
              <label v-if="enderecos.length" for="finalizacao-endereco-salvo" class="block text-sm">Endereço
                salvo</label>
              <select v-if="enderecos.length" id="finalizacao-endereco-salvo" v-model="enderecoId"
                class="campo-formulario w-full" @change="selecionarEndereco">
                <option value="">Informar endereço manualmente</option>
                <option v-for="endereco in enderecos" :key="endereco.id" :value="endereco.id">{{ endereco.rua }}, {{
                  endereco.numero }} · {{ endereco.cep }}</option>
              </select>
              <label v-if="simulacao && !enderecoId" class="block mt-2 text-sm"><input v-model="salvarEndereco"
                  type="checkbox" /> Salvar endereço na minha conta</label>
              <p v-if="erroEnderecos" class="mt-2 text-sm" role="alert">{{ erroEnderecos }} <button type="button"
                  class="link-textual" @click="carregarEnderecos">Tentar novamente</button></p>
            </div>

            <template v-if="secao.id === 'pagamento'">
              <p v-if="simulacao" class="mb-4 text-sm texto-suave">Compra demonstrativa. Use dados fictícios.</p>
              <p v-if="carregandoFormas" role="status">Carregando formas de pagamento…</p>
              <p v-else-if="erroFormas" role="alert">{{ erroFormas }} <button type="button" class="link-textual"
                  @click="carregarFormas">Tentar novamente</button></p>
              <p v-else-if="!formasPagamento.length" role="status">Nenhuma forma de pagamento disponível.</p>
              <fieldset class="m-0 mb-4 p-0 border-0">
                <legend class="sr-only">Forma de pagamento</legend>
                <div class="grid grid-cols-2 gap-2">
                  <label v-for="metodo in formasPagamento" :key="metodo.id" class="opcao-finalizacao cursor-pointer"
                    :class="{ 'opcao-selecionada': formaPagamento === metodo.id }">
                    <input v-model="formaPagamento" :value="metodo.id" name="forma-pagamento" type="radio" />
                    {{ metodo.rotulo }}
                  </label>
                </div>
              </fieldset>
            </template>

            <div class="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              <div v-for="campo in secao.campos" :key="campo.id" :class="{ 'sm:col-span-2': campo.larguraDupla }">
                <label :for="'finalizacao-' + campo.id" class="block text-sm font-medium">{{ campo.rotulo }}</label>
                <div class="flex flex-wrap items-stretch gap-2 mt-1">
                  <select v-if="campo.id === 'estado'" id="finalizacao-estado"
                    class="campo-formulario campo-finalizacao" :value="valores.estado" required
                    :aria-invalid="Boolean(erros.estado)"
                    :aria-describedby="erros.estado ? 'finalizacao-estado-erro' : null"
                    @change="atualizarCampo(campo, $event)">
                    <option value="">Selecione a UF</option>
                    <option v-for="estado in estados" :key="estado" :value="estado">{{ estado }}</option>
                  </select>

                  <input v-else :id="'finalizacao-' + campo.id" class="campo-formulario campo-finalizacao"
                    :type="campo.tipo || 'text'" :inputmode="campo.modoEntrada" :maxlength="campo.comprimentoMaximo"
                    :required="!campo.opcional" :placeholder="campo.exemplo" :value="valores[campo.id]"
                    :aria-invalid="Boolean(erros[campo.id])"
                    :aria-describedby="erros[campo.id] ? 'finalizacao-' + campo.id + '-erro' : null"
                    @input="atualizarCampo(campo, $event)"
                    @keydown.enter="campo.id === 'cep' && calcularAoPressionarEnter($event)" />

                  <button v-if="campo.id === 'cep'" id="finalizacao-cotacao" type="button"
                    :disabled="cotando || registrandoPedido" class="botao botao--contorno botao--compacto flex-shrink-0"
                    @click="calcularFrete">{{ cotando ? 'Calculando…' :
                    'Calcular frete' }}</button>
                  <button v-if="campo.id === 'cep'" type="button" :disabled="consultandoCep"
                    class="botao botao--contorno botao--compacto" @click="buscarEndereco">{{ consultandoCep ? 'Buscando…' : 'Buscar endereço' }}</button>
                </div>
                <p v-if="campo.id === 'cep' && mensagemCep" class="mt-2 text-sm" role="status">{{ mensagemCep }}</p>
                <p v-if="erros[campo.id]" :id="'finalizacao-' + campo.id + '-erro'" class="erro-finalizacao">
                  {{ erros[campo.id] }}
                </p>
              </div>

              <div v-if="secao.id === 'pagamento' && maximoParcelas > 1">
                <label for="finalizacao-parcelas" class="block text-sm font-medium">Parcelas</label>
                <select id="finalizacao-parcelas" v-model.number="parcelas"
                  class="campo-formulario campo-finalizacao mt-1">
                  <option v-for="quantidadeParcelas in maximoParcelas" :key="quantidadeParcelas"
                    :value="quantidadeParcelas">
                    {{ quantidadeParcelas === 1 ? '1 parcela' : quantidadeParcelas + ' parcelas' }}
                  </option>
                </select>
              </div>
            </div>

            <button v-if="secao.id === 'entrega' && !simulacao && !enderecoId" type="button"
              class="botao botao--contorno botao--compacto mt-4" @click="cadastrarEndereco">
              {{ salvandoEndereco ? 'Salvando…' : 'Cadastrar endereço' }}
            </button>
            <fieldset v-if="secao.id === 'entrega'" class="m-0 mt-5 p-0 border-0 min-w-0">
              <legend class="mb-2 text-sm font-medium">Entrega pelos Correios</legend>
              <div v-if="cotacaoAtiva" class="grid gap-2 sm:grid-cols-2">
                <label v-for="opcao in cotacaoAtiva.opcoes" :key="opcao.codigo" class="opcao-finalizacao cursor-pointer"
                  :class="{ 'opcao-selecionada': opcao.codigo === cotacaoAtiva.codigoSelecionado }">
                  <input name="frete" type="radio" :value="opcao.codigo"
                    :checked="cotacaoAtiva.codigoSelecionado === opcao.codigo"
                    @change="selecionarOpcao(opcao.codigo)" />
                  <span class="flex flex-1 flex-wrap items-baseline justify-between gap-x-2">
                    <strong class="font-medium">{{ opcao.nome }}</strong>
                    <span>{{ formatarPreco(opcao.preco) }}</span>
                    <small class="w-full text-xs texto-suave">{{ prazoEntrega(opcao.dias) }}</small>
                  </span>
                </label>
              </div>
              <p v-else-if="!erros.modalidade" class="text-sm texto-suave" role="status">
                {{ cotando ? 'Calculando opções de entrega…' : 'Calcule o frete para ver as opções.' }}
              </p>
              <p v-if="erros.modalidade" class="erro-finalizacao" role="alert">{{ erros.modalidade }}</p>
            </fieldset>
          </section>
        </fieldset>

        <aside class="lg:col-span-2 lg:sticky lg:top-24">
          <ResumoPedido :itens="itensResumo" :modalidade-frete="opcaoSelecionada" :subtotal="subtotal"
            :desconto="desconto" :total="total" mostrar-itens>
            <div v-if="!simulacao" class="mt-4">
              <label v-if="!cupom && !cupomRejeitado" for="cupom-finalizacao"
                class="block text-sm font-medium">Cupom</label>
              <div v-if="!cupom && !cupomRejeitado" class="mt-1 flex flex-wrap items-center gap-2">
                <input id="cupom-finalizacao" v-model.trim="codigoCupom" maxlength="48"
                  class="campo-formulario min-w-0" />
                <button type="button" class="botao botao--contorno botao--compacto"
                  :disabled="cupomBloqueado || !codigoCupom" @click="alterarCupom(false)">Aplicar cupom</button>
              </div>
              <button v-else type="button" class="link-textual text-sm" :disabled="cupomBloqueado"
                @click="alterarCupom(true)">
                Remover cupom {{ cupom }}
              </button>
              <p v-if="erroCupom" class="erro-finalizacao" role="alert">{{ erroCupom }}</p>
              <p class="mt-3 text-sm texto-suave">O pagamento é iniciado após registrar o pedido.</p>
            </div>
            <p v-if="erroPedido || temItensIndisponiveis" class="erro-finalizacao mt-3" role="alert">
              {{ erroPedido || 'Ajuste ou remova os itens indisponíveis no carrinho.' }}
            </p>
            <p v-if="revisaoValida" class="mt-3 text-sm" role="status">Valores confirmados pela API. Confira o resumo e
              confirme
              o pedido.</p>
            <button ref="confirmarPedido" type="submit" class="botao mt-5 w-full"
              :disabled="cupomBloqueado || temItensIndisponiveis || (simulacao ? !formatoSelecionado : !sessao)">
              {{ registrandoPedido ? 'Aguarde…' : simulacao ? 'Concluir pedido' : revisaoValida ? 'Confirmar pedido' : 'Revisar valores' }}
            </button>
          </ResumoPedido>
        </aside>
      </form>
    </div>
  </section>
</template>

<script>
import ResumoPedido from '@/modulos/carrinho/componentes/ResumoPedido.vue'
import IconeSeta from '@/compartilhado/componentes/IconeSeta.vue'
import PagamentoPedido from '@/modulos/pagamentos/componentes/PagamentoPedido.vue'
import { formatarPreco } from '@/compartilhado/utilitarios/formatacao'
import { enderecoPagamentoSeguro } from '@/compartilhado/utilitarios/endereco-seguro'
import { prazoEntrega, cepValido, selecionarFrete, mascararCep } from '@/modulos/frete/utilitarios/frete'
import { somenteDigitos } from '@/compartilhado/utilitarios/validacao'
import { ESTADOS_BRASILEIROS, SECOES_FINALIZACAO, valoresIniciaisFinalizacao, validarFinalizacao } from '../utilitarios/formulario-finalizacao'

const CAMPOS_ENDERECO = ['cep', 'rua', 'numero', 'complemento', 'bairro', 'cidade', 'estado']

export default {
  name: 'TelaFinalizacaoCompra',
  components: { ResumoPedido, IconeSeta, PagamentoPedido },
  data() {
    const cotacao = this.$store.state.fretes.cotacao
    const sessao = this.$store.state.autenticacao.sessao
    const endereco = cotacao && this.$store.state.usuarios.enderecos.find((item) => String(item.id) === String(cotacao.enderecoId))
    const valores = valoresIniciaisFinalizacao(cotacao ? cotacao.cep : '')
    if (endereco) CAMPOS_ENDERECO.forEach((campo) => { valores[campo] = endereco[campo] || '' })
    valores.cep = mascararCep(valores.cep)
    return {
      estados: ESTADOS_BRASILEIROS, codigoCupom: '', erroCupom: '', cupomRejeitado: false, alterandoCupom: false, salvandoEndereco: false,
      formasPagamento: [], formaPagamento: '', parcelas: 1, carregandoFormas: true, erroFormas: '',
      valores: { ...valores, nome: (endereco && endereco.destinatario) || (sessao ? sessao.nome : ''), email: sessao ? sessao.email : '' },
      erros: {}, cotando: false, controleCotacao: null, consultandoCep: false, controleCep: null, mensagemCep: '',
      enderecoId: cotacao && cotacao.enderecoId || '', salvarEndereco: false, erroEnderecos: '', avisoEndereco: '',
      registrandoPedido: false, pedido: null, erroPedido: '', revisao: null, tentativa: null,
    }
  },
  computed: {
    simulacao() { return this.$store.state.simulacao },
    sessao() { return this.$store.state.autenticacao.sessao },
    secoes() { return this.simulacao ? SECOES_FINALIZACAO : SECOES_FINALIZACAO.filter(({ id }) => id === 'entrega') },
    cupomBloqueado() { return this.cotando || this.consultandoCep || this.registrandoPedido || this.alterandoCupom || this.salvandoEndereco },
    enderecos() { return this.$store.state.usuarios.enderecos },
    carregandoCatalogo() { return this.$store.state.carrinho.carregando && !this.itensCarrinho.length || this.simulacao && this.$store.state.produtos.carregando },
    erroCatalogo() { return this.simulacao ? this.$store.state.produtos.erro : !this.itensCarrinho.length && this.$store.state.carrinho.erro },
    frete() { return this.$store.state.fretes.cotacao },
    itensCarrinho() { return this.$store.getters['carrinho/itens'] },
    itensResumo() { return this.revisaoValida && this.revisao.dados.itens || this.itensCarrinho },
    cupom() { return this.$store.getters['carrinho/cupom'] },
    subtotal() { return this.revisaoValida ? this.revisao.dados.subtotal : this.$store.getters['carrinho/subtotal'] },
    desconto() { return this.revisaoValida ? this.revisao.dados.desconto : this.$store.getters['carrinho/desconto'] },
    total() {
      if (this.revisaoValida) return this.revisao.dados.total
      return this.cotacaoAtiva ? this.$store.getters['carrinho/total'] : this.subtotal - this.desconto
    },
    temItensIndisponiveis() { return this.itensCarrinho.some((item) => item.quantidade > item.disponivel) },
    cotacaoAtiva() {
      return this.frete && this.frete.cep === somenteDigitos(this.valores.cep) &&
        String(this.frete.enderecoId || '') === String(this.enderecoId || '') ? this.frete : null
    },
    opcaoSelecionada() {
      if (this.revisaoValida) return this.revisao.dados.frete
      return this.cotacaoAtiva ? this.$store.getters['carrinho/modalidadeFrete'] : null
    },
    formatoSelecionado() { return this.formasPagamento.find((item) => item.id === this.formaPagamento) },
    maximoParcelas() { return this.formatoSelecionado ? this.formatoSelecionado.maximoParcelas : 1 },
    assinatura() {
      return JSON.stringify([
        this.valores, this.enderecoId, this.cotacaoAtiva && this.cotacaoAtiva.id,
        this.cotacaoAtiva && this.cotacaoAtiva.codigoSelecionado, this.formaPagamento, this.parcelas,
        this.itensCarrinho.map((item) => [item.produto.id, item.tamanho, item.variacaoId, item.quantidade, item.preco]),
        this.cupom, this.sessao && this.sessao.id,
      ])
    },
    revisaoValida() { return this.revisao && this.revisao.assinatura === this.assinatura },
    enderecoPagamento() { return enderecoPagamentoSeguro(this.pedido && this.pedido.pagamento && this.pedido.pagamento.endereco) },
  },
  watch: {
    sessao(sessao, anterior) {
      if (sessao) {
        if (!this.valores.nome) this.valores.nome = sessao.nome
        if (!this.valores.email) this.valores.email = sessao.email
        this.carregarEnderecos()
      }
      if (!sessao && anterior) {
        if (this.enderecoId) CAMPOS_ENDERECO.forEach((chave) => { this.valores[chave] = '' })
        if (this.valores.nome === anterior.nome) this.valores.nome = ''
        if (this.valores.email === anterior.email) this.valores.email = ''
        this.enderecoId = ''
        this.salvarEndereco = false
      }
    },
    formaPagamento() { this.parcelas = 1 },
  },
  created() {
    if (this.simulacao) this.carregarFormas()
    if (this.sessao) this.carregarEnderecos()
  },
  beforeDestroy() {
    if (this.controleCotacao) this.controleCotacao.abort()
    if (this.controleCep) this.controleCep.abort()
    if (this.controleRevisao) this.controleRevisao.abort()
  },
  methods: {
    formatarPreco, prazoEntrega,
    recarregarCatalogo() { return this.$store.dispatch(this.simulacao ? 'produtos/carregar' : 'carrinho/carregar').catch(() => { }) },
    definirFrete(cotacao) { this.$store.dispatch('fretes/guardarCotacao', cotacao) },
    async carregarFormas() {
      this.carregandoFormas = true
      this.erroFormas = ''
      try {
        this.formasPagamento = await this.$store.dispatch('listarFormasPagamento')
        this.formaPagamento = this.formasPagamento.length ? this.formasPagamento[0].id : ''
      } catch (erro) {
        this.erroFormas = erro.message
      } finally {
        this.carregandoFormas = false
      }
    },
    async carregarEnderecos() {
      this.erroEnderecos = ''
      try {
        await this.$store.dispatch('usuarios/listarEnderecos')
      } catch (erro) {
        this.erroEnderecos = erro.message
      }
    },
    selecionarEndereco() {
      const endereco = this.enderecos.find((item) => String(item.id) === String(this.enderecoId))
      if (this.controleCotacao) this.controleCotacao.abort()
      if (this.controleCep) this.controleCep.abort()
      this.cotando = false
      this.consultandoCep = false
      this.mensagemCep = ''
      this.definirFrete(null)
      if (!endereco) return
      CAMPOS_ENDERECO.forEach((chave) => { this.valores[chave] = endereco[chave] || '' })
      this.valores.cep = mascararCep(this.valores.cep)
      if (endereco.destinatario) this.valores.nome = endereco.destinatario
      this.erros = {}
      this.calcularFrete()
    },
    atualizarCampo(campo, evento) {
      const valor = campo.mascara ? campo.mascara(evento.target.value) : evento.target.value
      if (evento.target.value !== valor) evento.target.value = valor
      if (this.enderecoId && CAMPOS_ENDERECO.includes(campo.id) && this.valores[campo.id] !== valor) {
        this.enderecoId = ''
        if (this.controleCotacao) this.controleCotacao.abort()
        this.cotando = false
        this.definirFrete(null)
      }
      if (campo.id === 'cep' && this.valores.cep !== valor) {
        if (this.controleCotacao) this.controleCotacao.abort()
        if (this.controleCep) this.controleCep.abort()
        this.consultandoCep = false
        this.cotando = false
        this.mensagemCep = ''
        this.$delete(this.erros, 'modalidade')
        if (this.frete && this.frete.cep !== somenteDigitos(valor)) this.definirFrete(null)
      }
      this.valores[campo.id] = valor
      this.$delete(this.erros, campo.id)
    },
    calcularAoPressionarEnter(evento) {
      evento.preventDefault()
      this.calcularFrete()
    },
    async buscarEndereco() {
      if (this.consultandoCep) return
      const cep = somenteDigitos(this.valores.cep)
      if (!cepValido(cep)) {
        this.$set(this.erros, 'cep', 'Informe um CEP válido.')
        return
      }
      const controle = new AbortController()
      this.controleCep = controle
      const anteriores = { ...this.valores }
      this.consultandoCep = true
      this.mensagemCep = ''
      try {
        const endereco = await this.$store.dispatch('usuarios/consultarCep', { cep, sinal: controle.signal })
        if (controle.signal.aborted) return
        for (const chave of ['rua', 'bairro', 'cidade', 'estado']) {
          if (endereco[chave] && this.valores[chave] === anteriores[chave]) {
            this.valores[chave] = endereco[chave]
            this.$delete(this.erros, chave)
          }
        }
        this.mensagemCep = 'Endereço encontrado. Confira e complete o número.'
      } catch (erro) {
        if (!controle.signal.aborted) this.mensagemCep = erro.message
      } finally {
        if (!controle.signal.aborted) this.consultandoCep = false
      }
    },
    async calcularFrete() {
      if (this.cotando || this.registrandoPedido) return
      const cep = somenteDigitos(this.valores.cep)
      if (!cepValido(cep)) {
        this.$set(this.erros, 'cep', 'Informe um CEP válido.')
        return
      }
      const controle = new AbortController()
      this.controleCotacao = controle
      this.cotando = true
      this.$delete(this.erros, 'cep')
      this.$delete(this.erros, 'modalidade')
      try {
        const { id, opcoes, expiraEm } = await this.$store.dispatch('fretes/cotar', { cep, enderecoId: this.enderecoId || undefined, sinal: controle.signal })
        if (!controle.signal.aborted) this.definirFrete({ ...selecionarFrete(cep, opcoes, this.cotacaoAtiva && this.cotacaoAtiva.codigoSelecionado), id, expiraEm, enderecoId: this.enderecoId })
      } catch (erro) {
        if (!controle.signal.aborted) this.$set(this.erros, 'modalidade', erro.message)
      } finally {
        if (!controle.signal.aborted) this.cotando = false
      }
    },
    selecionarOpcao(codigoSelecionado) {
      this.definirFrete({ ...this.cotacaoAtiva, codigoSelecionado })
      this.$delete(this.erros, 'modalidade')
    },
    enderecoInformado() {
      const endereco = Object.fromEntries(CAMPOS_ENDERECO.map((chave) => [chave, String(this.valores[chave] || '').trim()]))
      endereco.cep = somenteDigitos(endereco.cep)
      return endereco
    },
    async cadastrarEndereco() {
      if (this.salvandoEndereco) return
      this.erroEnderecos = ''
      this.erros = validarFinalizacao(this.valores, true, this.secoes)
      if (Object.keys(this.erros).length) return
      this.salvandoEndereco = true
      try {
        const endereco = await this.$store.dispatch('usuarios/cadastrarEndereco', this.enderecoInformado())
        this.enderecoId = endereco.id
        this.selecionarEndereco()
      } catch (erro) {
        this.erroEnderecos = erro.message
      } finally {
        this.salvandoEndereco = false
      }
    },
    async alterarCupom(remover) {
      if (this.cupomBloqueado) return
      this.alterandoCupom = true
      this.erroCupom = ''
      try {
        await this.$store.dispatch(remover ? 'carrinho/removerCupom' : 'carrinho/aplicarCupom', this.codigoCupom)
        this.codigoCupom = ''
        this.cupomRejeitado = false
        this.erroPedido = ''
        this.revisao = null
        this.tentativa = null
        this.definirFrete(null)
      } catch (erro) {
        this.erroCupom = erro.message
      } finally {
        this.alterandoCupom = false
      }
    },
    async concluirPedido() {
      if (this.cupomBloqueado || !this.itensCarrinho.length || this.pedido || this.temItensIndisponiveis) return
      this.erroPedido = ''
      this.erros = validarFinalizacao(this.valores, this.opcaoSelecionada, this.secoes)
      const primeiroErro = Object.keys(this.erros)[0]
      if (primeiroErro) {
        const destino = primeiroErro === 'modalidade' ? 'cotacao' : primeiroErro
        this.$nextTick(() => this.$refs.finalizacao && this.$refs.finalizacao.querySelector('#finalizacao-' + destino).focus())
        return
      }
      if (this.simulacao ? !this.formatoSelecionado : !this.sessao) return
      const assinatura = this.assinatura
      const { nome, email, telefone } = this.valores
      const endereco = this.enderecoInformado()
      const dadosEntrega = { enderecoId: this.enderecoId || undefined, cotacaoId: this.cotacaoAtiva.id, codigoFrete: this.opcaoSelecionada.codigo }
      const dadosPagamento = { formaPagamento: this.formaPagamento, parcelas: this.parcelas }
      this.registrandoPedido = true
      try {
        if (!this.simulacao && !this.revisaoValida) {
          const controle = new AbortController()
          this.controleRevisao = controle
          const dados = await this.$store.dispatch('carrinho/resumir', { ...dadosEntrega, endereco, sinal: controle.signal })
          if (!controle.signal.aborted && assinatura === this.assinatura) {
            this.revisao = { assinatura, dados }
            this.$nextTick(() => this.$refs.confirmarPedido && this.$refs.confirmarPedido.focus())
          }
          return
        }
        const resumoId = this.revisaoValida ? this.revisao.dados.id : undefined
        if (!this.tentativa || this.tentativa.assinatura !== assinatura || this.tentativa.resumoId !== resumoId) {
          const chave = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (valor) => valor.toString(16).padStart(2, '0')).join('')
          this.tentativa = { assinatura, chave, resumoId }
        }
        const sessao = this.sessao
        const guardarEndereco = sessao && this.salvarEndereco && !this.enderecoId
        this.pedido = await this.$store.dispatch('pedidos/registrarPedido', {
          ...dadosEntrega, ...dadosPagamento, endereco, chave: this.tentativa.chave,
          cliente: { nome: nome.trim(), email: email.trim(), telefone: somenteDigitos(telefone) },
          frete: this.simulacao ? this.opcaoSelecionada : undefined, cupom: this.simulacao ? this.cupom : undefined,
          resumoId,
        })
        this.valores = valoresIniciaisFinalizacao()
        this.$nextTick(() => this.$refs.confirmacao && this.$refs.confirmacao.focus())
        if (guardarEndereco && sessao === this.sessao) {
          try {
            await this.$store.dispatch('usuarios/cadastrarEndereco', { ...endereco, destinatario: nome.trim() })
          } catch (erro) {
            this.avisoEndereco = 'O pedido foi registrado. ' + erro.message
          }
        }
      } catch (erro) {
        this.erroPedido = erro.message
        if (erro.campos) {
          const camposFormulario = this.secoes.flatMap((secao) => secao.campos.map((campo) => campo.id))
          camposFormulario.forEach((campo) => {
            if (typeof erro.campos[campo] === 'string') this.$set(this.erros, campo, erro.campos[campo])
          })
        }
        if ([401, 409, 422].includes(erro.estadoHttp)) {
          this.revisao = null
          this.tentativa = null
          if (erro.codigo === 'cotacao-expirada' || (erro.codigo === 'revisao-expirada' && Date.parse(this.frete && this.frete.expiraEm) <= Date.now())) this.definirFrete(null)
          if (['cupom-invalido', 'cupom-alterado'].includes(erro.codigo)) {
            this.cupomRejeitado = erro.codigo === 'cupom-invalido'
            await this.recarregarCatalogo()
          }
          if (['estoque-alterado', 'preco-alterado', 'carrinho-alterado'].includes(erro.codigo)) {
            await this.recarregarCatalogo()
          }
        }
      } finally {
        this.registrandoPedido = false
      }
    },
  },
}
</script>


<style scoped>
.seta-voltar-finalizacao {
  transform: rotate(180deg);
}

.campo-finalizacao {
  display: block;
  width: 100%;
}

.campo-finalizacao[aria-invalid='true'] {
  border-color: #a33;
}

.opcao-finalizacao {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 10px;
  border: 1px solid var(--cor-borda);
  background: var(--cor-clara);
  font-size: 14px;
  line-height: 1.25;
}

.opcao-selecionada {
  border-color: var(--cor-preta);
}

.opcao-finalizacao input {
  flex-shrink: 0;
  margin: 0;
  accent-color: var(--cor-preta);
}

.erro-finalizacao {
  margin-top: 4px;
  color: #962626;
  font-size: 12px;
}

button:disabled {
  opacity: 0.55;
  cursor: default;
}
</style>
