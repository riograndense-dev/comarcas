/** Cor do atingimento: vermelho < 70%, amarelo < 100%, verde >= 100%. */
export const corAtingimento = (pct) => (pct == null ? '#98bd8a' : pct >= 100 ? '#4f7d42' : pct >= 70 ? '#c9a516' : '#ba2020')
