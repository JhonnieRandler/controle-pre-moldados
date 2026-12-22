/* Controle de pré-moldados no Firestore (controles/premoldados) — leitura ao vivo e gravação de lançamentos.

   controles/premoldados/fabricacao/concretagem  { itens: { id: { id, seg, tipo, qtd, data, por, porNome, criadoEm } },
                                                   atualizado_em }   peças concretadas na fábrica, por tipo e segmento
                                                   (público; grava o administrador e a Produção com "Pré-moldados")
   controles/premoldados/historico/{auto}        { em, por, porNome, tipo, acao, alvo, item, antes, depois }  uma linha por
                                                   alteração, na mesma gravação; só acrescenta (Gestão e admin leem)

   O cadastro das peças (tipos e quantidades) vem dos desenhos de arranjo, em js/dados/pecas.js — não fica no banco.
   Este módulo não grava nada em controles/estacas. */
import { db } from "./firebase-init.js";
import { refColecao, refDoc } from "./controles.js";
import {
  onSnapshot, writeBatch, FieldPath, deleteField, serverTimestamp, doc, getDocs, query, orderBy, limit,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

export const ID = "premoldados";
const refConc = () => refDoc(ID, "fabricacao", "concretagem");

/** Ouve os lançamentos de concretagem: cb(itens) agora e a cada mudança. Devolve a função que para. */
export const ouvirConcretagem = (cb, erro) =>
  onSnapshot(refConc(), (d) => cb(d.exists() ? d.data().itens || {} : {}), erro);

/** Últimas linhas do histórico, da mais nova para a mais antiga (só Gestão e admin conseguem ler). */
export async function historico(n = 300) {
  const s = await getDocs(query(refColecao(ID, "historico"), orderBy("em", "desc"), limit(n)));
  return s.docs.map((d) => ({ id: d.id, ...d.data(), em: d.data().em?.toDate?.() || null }));
}

/** Grava (lancamento) ou apaga (lancamento = null) o item id, com a linha do histórico na mesma operação. */
export async function gravar(id, lancamento, antes, autor = {}) {
  const b = writeBatch(db), ref = refConc();
  b.set(ref, { atualizado_em: serverTimestamp() }, { merge: true });
  b.update(ref, new FieldPath("itens", id), lancamento ?? deleteField());
  const js = (x) => (x == null ? null : JSON.stringify(x)), alvo = (lancamento || antes);
  b.set(doc(refColecao(ID, "historico")), {
    em: serverTimestamp(), por: autor.email || null, porNome: autor.nome || null, tipo: "concretagem",
    acao: !antes ? "criar" : !lancamento ? "excluir" : "alterar", alvo: alvo ? `${alvo.seg}|${alvo.tipo}` : null, item: id,
    antes: js(antes), depois: js(lancamento),
  });
  await b.commit();
}
