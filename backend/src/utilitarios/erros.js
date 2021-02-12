class ErroAplicacao extends Error {
  constructor(estadoHttp, codigo, mensagem, campos) {
    super(mensagem);
    this.estadoHttp = estadoHttp;
    this.codigo = codigo;
    this.campos = campos;
  }
}

module.exports = ErroAplicacao;
