// Confere js/saldo.js. Uso: node ferramentas/testar_saldo.mjs
import assert from "node:assert/strict";
import { recusa } from "../js/saldo.js";
const k = "02|PM-1", c = (data, qtd) => ({ seg: "02", tipo: "PM-1", data, qtd }), m = (data) => ({ seg: "02", tipo: "PM-1", data });
const est = (concretagem, montagem = {}) => ({ concretagem, montagem });
const base = est({ a: c("2026-12-01", 2), b: c("2026-12-15", 2) }, { p1: m("2026-12-10"), p2: m("2026-12-10") });
const com = (x) => est({ ...base.concretagem, ...x.conc }, { ...base.montagem, ...x.mont });
assert.equal(recusa(base, com({ conc: { n: c("2026-12-20", 6) } }), k, 10), null);               // completa o projeto
assert.match(recusa(base, com({ conc: { n: c("2026-12-20", 7) } }), k, 10), /projeto/);          // passa em 1
assert.equal(recusa(base, com({ mont: { p3: m("2026-12-15") } }), k), null);                     // concretada no mesmo dia
assert.match(recusa(base, com({ mont: { p3: m("2026-12-05") } }), k), /montadas/);               // retroativa: 3 montadas x 2 em 10/12
assert.match(recusa(base, est({ b: base.concretagem.b }, base.montagem), k), /montadas/);        // excluir a concretagem antiga
const ruim = est({ a: c("2026-12-01", 12) });
assert.equal(recusa(ruim, est({}), k, 10), null);                                                // corrigir excesso antigo
assert.equal(recusa(base, com({ conc: { n: { ...c("2026-12-20", 99), tipo: "PM-2" } } }), k, 4), null);   // outro tipo não conta
console.log("ok");
