/* Controle de pré-moldados no Firestore (controles/premoldados) — leitura ao vivo e gravação de lançamentos.

   controles/premoldados/fabricacao/concretagem  { itens: { id: { id, seg, tipo, qtd, data, por, criadoEm } },
                                                   atualizado_em }   peças concretadas na fábrica, por tipo e segmento
                                                   (público, por isso por = uid da conta, nunca nome ou e-mail; grava o administrador e a Produção com "Pré-moldados")
   controles/premoldados/fabricacao/montagem     { itens: { id da peça: { id, seg, tipo, data, por, criadoEm } },
                                                   atualizado_em }   peças montadas, uma a uma (código da planta, ex. 01B-PM-201-017)
   controles/premoldados/projetos/cores          { cores: { "seg|tipo": situação }, ref }   cor de cada tipo no mapa por projeto (só acesso aprovado;
                                                   gravado pelo Painel Gerencial a cada controle de projetos)
   controles/premoldados/historico/{auto}        { em, por, porNome, tipo, acao, alvo, item, antes, depois, motivo }  uma linha por
                                                   alteração, na mesma gravação; só acrescenta (só o administrador lê)

   O cadastro das peças (tipos e quantidades) vem dos desenhos de arranjo, em js/dados/pecas.js — não fica no banco.
   Das estacas só LÊ os apontamentos públicos (controles/estacas/apontamentos), para saber quais já foram arrasadas.
   Este módulo não grava nada em controles/estacas. */
import { refColecao, refDoc, ouvir, transacao } from "../../controles/firebase/controles.js";
import { recusa } from "../js/saldo.js";
import {
  deleteField, serverTimestamp, doc, getDocs, query, orderBy, limit,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

export const ID = "premoldados";
const refConc = (qual = "concretagem") => refDoc(ID, "fabricacao", qual);

/** Ouve os lançamentos de concretagem: cb(itens) agora e a cada mudança. Devolve a função que para. */
export const ouvirConcretagem = (cb, erro) =>
  ouvir(refConc(), (d) => cb(d.exists() ? d.data().itens || {} : {}), erro);

/** Ouve as montagens: cb(itens) agora e a cada mudança. */
export const ouvirMontagem = (cb, erro) =>
  ouvir(refConc("montagem"), (d) => cb(d.exists() ? d.data().itens || {} : {}), erro);

/** Situação do projeto de cada tipo, para as cores do mapa: cb({ "seg|tipo": situação } ou null se nada foi publicado). */
export const ouvirCores = (cb, erro) => ouvir(refDoc(ID, "projetos", "cores"), (d) => cb(d.exists() ? d.data().cores || null : null), erro);

/** Estacas arrasadas (etapa MA concluída), lidas dos apontamentos públicos do controle de estacas: cb(Map id -> data). */
export const ouvirArrasadas = (cb, erro) =>
  ouvir(refColecao("estacas", "apontamentos"), (s) => {
    const m = new Map();
    for (const d of s.docs) for (const a of Object.values(d.data().itens || {}))
      if (a.etapa === "MA" && a.concluida && a.data && !(m.get(a.estacaId) <= a.data)) m.set(a.estacaId, a.data);
    cb(m);
  }, erro);

/** Últimas linhas do histórico, da mais nova para a mais antiga (só o administrador consegue ler). */
export async function historico(n = 300) {
  const s = await getDocs(query(refColecao(ID, "historico"), orderBy("em", "desc"), limit(n)));
  return s.docs.map((d) => ({ id: d.id, ...d.data(), em: d.data().em?.toDate?.() || null }));
}

/** Grava (lancamento) ou apaga (lancamento = null) o item id de "concretagem" ou "montagem", com a linha do histórico
    na mesma operação (motivo: por que excluiu). Relê os lançamentos no servidor antes de gravar e recusa se outra
    pessoa mudou algo que torne este inválido. projeto = quantidade do tipo no segmento. */
export async function gravar(id, lancamento, antes, autor = {}, { qual = "concretagem", motivo = null, projeto } = {}) {
  const js = (x) => (x == null ? null : JSON.stringify(x)), alvo = (lancamento || antes);
  return transacao(async (tx) => {
  const agora = {};
  for (const q of ["concretagem", "montagem"]) agora[q] = (await tx.get(refConc(q))).data()?.itens || {};
  const atual = agora[qual][id];
  if (lancamento && atual) throw new Error("outra pessoa já lançou esta peça");
  if (!lancamento && !atual) throw new Error("outra pessoa já excluiu este lançamento");
  const novos = { ...agora[qual] }; if (lancamento) novos[id] = lancamento; else delete novos[id];
  const nao = recusa(agora, { ...agora, [qual]: novos }, `${alvo.seg}|${alvo.tipo}`, projeto);
  if (nao) throw new Error(nao);
  tx.set(refConc(qual), { itens: { [id]: lancamento ?? deleteField() }, atualizado_em: serverTimestamp() }, { merge: true });
  tx.set(doc(refColecao(ID, "historico")), {
    em: serverTimestamp(), por: autor.email || null, porNome: autor.nome || null, tipo: qual,
    acao: !antes ? "criar" : !lancamento ? "excluir" : "alterar", alvo: alvo ? `${alvo.seg}|${alvo.tipo}` : null, item: id,
    antes: js(antes), depois: js(lancamento), ...(motivo ? { motivo } : {}),
  });
  });
}
