// Os lançamentos são públicos: não podem levar nome nem e-mail de quem lançou (LGPD), só o uid da conta.
// Uso: node ferramentas/testar_publico.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const itens = [...readFileSync(new URL("../js/app.js", import.meta.url), "utf8").matchAll(/const novo = \{(.*?)\};/g)].map((m) => m[1]);
assert.equal(itens.length, 2);                                   // concretagem e montagem
for (const i of itens) {
  assert.match(i, /\bpor: SES\.uid\b/);
  assert.doesNotMatch(i, /nome|email|autor/i);
}
console.log("ok");
