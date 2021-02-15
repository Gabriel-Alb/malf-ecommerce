/* global process: readonly */
export const AMBIENTE = {
  simulacao:
    process.env.VUE_APP_SIMULACAO === "true" ||
    (process.env.NODE_ENV === "test" &&
      process.env.VUE_APP_SIMULACAO !== "false"),
  baseApi: process.env.VUE_APP_BASE_API || "/api/v1",
  tempoLimite: Number(process.env.VUE_APP_TEMPO_LIMITE_API) || 10000,
};
