/* Conferência do saldo de peças, usada na gravação com os dados lidos do servidor (firebase/premoldados.js).
   Teste: node ferramentas/testar_saldo.mjs */

/** { excesso, falta } de um tipo num segmento (k = "seg|tipo"):
    excesso = concretadas além do projeto; falta = maior número de peças montadas sem concretagem até a mesma data. */
export function saldo(itens, montagens, k, projeto = Infinity) {
  const doTipo = (m) => Object.values(m || {}).filter((i) => `${i.seg}|${i.tipo}` === k);
  const conc = doTipo(itens), mont = doTipo(montagens);
  const ate = (l, data, qtd) => l.reduce((t, i) => t + (data == null || i.data <= data ? qtd(i) : 0), 0);
  return {
    excesso: Math.max(0, ate(conc, null, (i) => +i.qtd || 0) - projeto),
    falta: Math.max(0, ...mont.map(({ data }) => ate(mont, data, () => 1) - ate(conc, data, (i) => +i.qtd || 0))),
  };
}

/** Motivo para recusar a mudança (texto) ou null. Só recusa o que piora o saldo: corrigir lançamento antigo errado
    continua possível. antes/depois = { concretagem: itens, montagem: itens }. */
export function recusa(antes, depois, k, projeto) {
  const a = saldo(antes.concretagem, antes.montagem, k, projeto), d = saldo(depois.concretagem, depois.montagem, k, projeto);
  if (d.excesso > a.excesso) return "outra pessoa já lançou peças deste tipo e a quantidade passaria do projeto";
  if (d.falta > a.falta) return "haveria mais peças montadas do que concretadas em alguma data";
  return null;
}
