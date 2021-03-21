function agendarRotina(intervalo, executar, registrarFalha) {
  if (!intervalo) return async () => {};
  let encerrando = false;
  let tarefa;
  let timer;
  function rodar() {
    tarefa = Promise.resolve()
      .then(executar)
      .catch(registrarFalha)
      .finally(() => {
        if (!encerrando) {
          timer = setTimeout(rodar, intervalo);
          timer.unref();
        }
      });
  }
  rodar();
  return async () => {
    encerrando = true;
    clearTimeout(timer);
    await tarefa;
  };
}

module.exports = agendarRotina;
