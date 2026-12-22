/* Carregador da página (index.html), no mesmo padrão do controle de estacas.
   1. lê a sessão de login (mesma conta e mesma lista de acessos dos outros controles);
   2. pelo perfil escolhe o modo (body.dataset.modo):
        leitura     público (sem login ou sem acesso): Painel e Lançamentos
        fiscal      igual ao público, por enquanto
        campo       Produção; lança se tiver a marcação "Pré-moldados" (acessos/{e-mail}.pode)
        cronograma  Gestão: vê tudo, inclusive o histórico, sem gravar
        edicao      administrador: tudo e grava
   3. ouve ao vivo os lançamentos (controles/premoldados) e carrega o app.
   O modo só decide o que aparece: as regras do Firestore recusam no servidor qualquer gravação sem o papel certo. */
import { ligarAnalytics } from "../firebase/firebase-init.js";

const V = new URL(import.meta.url).searchParams.get("v");
const comV = (u) => (V ? `${u}?v=${V}` : u);
const script = (src) => new Promise((ok, erro) => {
  const s = document.createElement("script");
  s.src = src; s.onload = ok; s.onerror = () => erro(new Error("não foi possível carregar " + src));
  document.body.appendChild(s);
});
const jaEntrou = () => { try { return ["dragagem.conta", "otws.conta"].some((k) => localStorage.getItem(k) === "1"); } catch (e) { return false; } };

async function lerSessao() {
  if (!jaEntrou()) return { email: null, papel: null };
  try { return await (await import("../firebase/conta.js")).sessao(); }
  catch (e) { console.warn("Login:", e); return { email: null, papel: null, erro: e }; }
}
const aviso = (msg) => { const el = document.getElementById("sk-texto"); if (el) el.textContent = msg; };
const erroNaTela = (msg) => {
  const el = document.getElementById("carregando"); if (!el) return;
  el.hidden = false; el.innerHTML = "<div class=\"sk-erro\"></div>"; el.firstChild.textContent = msg;
};

// administrador vendo o app como outro perfil (só nesta aba)
const VER_COMO = ["gestao", "campo", "fiscal", "publico"];
async function iniciar() {
  let ses = await lerSessao();
  let verComo = null; try { verComo = sessionStorage.getItem("premoldados.verComo"); } catch (e) {}
  if (ses.papel === "admin" && VER_COMO.includes(verComo)) ses = { ...ses, papelReal: "admin", verComo,
    papel: verComo === "publico" ? null : verComo, pode: ["premoldados"] };
  const edicao = ses.papel === "admin", verCron = edicao || ses.papel === "gestao", campo = ses.papel === "campo";
  document.body.dataset.modo = edicao ? "edicao" : verCron ? "cronograma" : campo ? "campo" : ses.papel === "fiscal" ? "fiscal" : "leitura";
  const lanca = edicao || (campo && (ses.pode || []).includes("premoldados"));
  document.body.dataset.lancaPm = lanca ? "1" : "";
  window.SESSAO = ses;

  aviso("Carregando dados…");
  const E = await import("../firebase/premoldados.js");
  await script(comV("js/dados/pecas.js"));
  await script(comV("js/dados/planta.js"));
  await script(comV("js/dados/fundo.js"));
  const autor = { email: ses.email, nome: ses.nome || ses.nomeGoogle || null };
  // PM.gravar é o único caminho de gravação do app (nos testes, troque por uma função que não grava)
  window.PM = { E, edicao, verCron, lanca, autor, gravar: (id, novo, antes, op) => E.gravar(id, novo, antes, autor, op) };
  const itens = await new Promise((ok) => {
    let primeiro = true;
    E.ouvirConcretagem((it) => { if (primeiro) { primeiro = false; ok(it); } else window.aoAtualizar?.(it); },
      (e) => { console.warn("Firebase:", e.code || e); if (primeiro) { primeiro = false; ok({}); } });
  });
  window.PM.itens = itens;
  // montagens e estacas arrasadas: chegam depois, sem segurar a abertura da página
  window.PM.montagens = {}; window.PM.arrasadas = new Map();
  const falhou = (o) => (e) => console.warn(`Firebase (${o}):`, e.code || e);
  E.ouvirMontagem((m) => { window.PM.montagens = m; window.aoMontagem?.(m); }, falhou("montagem"));
  E.ouvirArrasadas((m) => { window.PM.arrasadas = m; window.aoArrasadas?.(m); }, falhou("estacas"));
  await script(comV("js/app.js"));
  { const c = document.getElementById("carregando"); c.classList.add("sai"); setTimeout(() => (c.hidden = true), 400); }
  document.body.classList.add("pronto");

  const conta = await import(comV("./conta.js"));
  conta.montar(ses, { comV });
  ligarAnalytics().catch(() => {});
}

iniciar().catch((e) => {
  console.error(e);
  erroNaTela("Erro ao abrir: " + String(e.message || e) + ". Recarregue a página; se continuar, avise o administrador.");
});
