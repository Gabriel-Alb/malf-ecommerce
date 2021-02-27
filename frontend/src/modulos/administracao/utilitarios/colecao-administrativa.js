const POR_PAGINA = 20;

export function criarColecaoAdministrativa(colecao) {
  return {
    data: () => ({
      pagina: 1,
      respostaColecao: null,
      carregandoColecao: true,
      erroColecao: "",
    }),
    computed: {
      simulacao() {
        return this.$store.state.simulacao;
      },
      totalColecao() {
        return this.simulacao
          ? this.itensDemonstracao.length
          : this.respostaColecao
          ? this.respostaColecao.total
          : 0;
      },
      ultimaPagina() {
        return Math.max(1, Math.ceil(this.totalColecao / POR_PAGINA));
      },
      itensDaPagina() {
        if (!this.simulacao)
          return this.respostaColecao ? this.respostaColecao.itens : [];
        const inicio = (this.pagina - 1) * POR_PAGINA;
        return this.itensDemonstracao.slice(inicio, inicio + POR_PAGINA);
      },
    },
    watch: {
      filtrosColecao() {
        this.pagina = 1;
        this.carregarColecao(this.simulacao ? 0 : 220);
      },
      ultimaPagina(pagina) {
        if (this.simulacao && this.pagina > pagina) this.pagina = pagina;
      },
    },
    created() {
      this.carregarColecao();
    },
    beforeDestroy() {
      this.cancelarColecao();
    },
    methods: {
      irParaPagina(pagina) {
        this.pagina = pagina;
        this.carregarColecao();
      },
      cancelarColecao() {
        clearTimeout(this.temporizadorColecao);
        if (this.controleColecao) this.controleColecao.abort();
      },
      carregarColecao(atraso = 0) {
        if (this.simulacao) {
          this.carregandoColecao = false;
          return;
        }
        this.cancelarColecao();
        this.carregandoColecao = true;
        this.erroColecao = "";
        this.respostaColecao = null;
        if (atraso)
          this.temporizadorColecao = setTimeout(this.solicitarColecao, atraso);
        else return this.solicitarColecao();
      },
      async solicitarColecao() {
        const controle = new AbortController();
        this.controleColecao = controle;
        try {
          const resposta = await this.$store.dispatch("administracao/listar", {
            colecao,
            ...this.filtrosColecao,
            pagina: this.pagina,
            porPagina: POR_PAGINA,
            sinal: controle.signal,
          });
          if (controle.signal.aborted) return;
          const ultima = Math.max(1, Math.ceil(resposta.total / POR_PAGINA));
          if (this.pagina > ultima) return this.irParaPagina(ultima);
          this.respostaColecao = resposta;
        } catch (erro) {
          if (!controle.signal.aborted) this.erroColecao = erro.message;
        } finally {
          if (!controle.signal.aborted) this.carregandoColecao = false;
        }
      },
    },
  };
}
