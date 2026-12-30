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
import { lerSessao, script, carregar3D } from "../../controles/js/sessao.js";
import "../../controles/js/teclado.js";
import "../../controles/js/relatorio.js";
import { ligarPdf } from "../../controles/js/imprimir.js";
import { celular } from "../../controles/js/celular.js";
import { alturaPlanta, ligarGestos } from "../../controles/js/gestos.js";
import { montar as montarConta } from "../../controles/js/conta.js";
import { avisarProjetos, desenhosDe, situacaoTipos, SIT_PROJ } from "../../controles/js/projetos.js";

const V = new URL(import.meta.url).searchParams.get("v");
const comV = (u) => (V ? `${u}?v=${V}` : u);
const aviso = (msg) => { const el = document.getElementById("sk-texto"); if (el) el.textContent = msg; };
const erroNaTela = (msg) => {
  const el = document.getElementById("carregando"); if (!el) return;
  el.hidden = false; el.innerHTML = "<div class=\"sk-erro\"></div>"; el.firstChild.textContent = msg;
};

async function iniciar() {
  const ses = await lerSessao();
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
  // sem a resposta do servidor a página não abre: zero lançamentos e "não consegui ler" não podem parecer a mesma coisa
  await new Promise((ok, falha) => E.ouvirConcretagem((it) => { window.PM.itens = it; ok(); window.aoAtualizar?.(it); }, falha));
  // montagens e estacas arrasadas: chegam depois, sem segurar a abertura da página
  window.PM.montagens = {}; window.PM.arrasadas = new Map();
  const falhou = (o) => (e) => console.warn(`Firebase (${o}):`, e.code || e);
  E.ouvirMontagem((m) => { window.PM.montagens = m; window.aoMontagem?.(m); }, falhou("montagem"));
  E.ouvirArrasadas((m) => { window.PM.arrasadas = m; window.aoArrasadas?.(m); }, falhou("estacas"));
  if (ses.papel) E.ouvirCores((c) => { window.PM.cores = c; window.aoProjetos?.(); }, falhou("projetos"));
  window.carregar3D = carregar3D; window.SIT_PROJ = SIT_PROJ;                            // js/app.js não é módulo
  window.alturaPlanta = alturaPlanta; window.ligarGestos = ligarGestos;          // js/app.js é script comum, não módulo
  await script(comV("js/app.js"));
  ligarPdf({ titulo: "Controle de Pré-moldados · Painel", ao: "#b-relatorio", tela: "#tab-painel" });
  celular({ curto: { lancar: "Lançar" }, tabelas: { "#t-resumo": 0, "#t-tipos": 2, "#t-hoje": 0, "#t-lanc": 0, "#t-hist": 0, "#dlg-b table.vx-tab": 0 } });
  { const c = document.getElementById("carregando"); c.classList.add("sai"); setTimeout(() => (c.hidden = true), 400); }
  document.body.classList.add("pronto");

  // gestão e administradores: desenho com revisão nova e, no mapa e na ficha, a situação de cada desenho
  if (verCron) {
    const P = window.PECAS, usados = [...P.quantidades.map((q) => [q.seg, q.desenho]), ...Object.values(P.tipos).map((t) => ["Formas", t.forma])];
    avisarProjetos(document.getElementById("proj-aviso"), usados.flatMap(([onde, t]) => desenhosDe(t).map((d) => ({ ...d, onde })))).then((c) => {
      if (c) { window.PM.projetos = situacaoTipos(window.PLANTA.liberacao, c.docs); window.aoProjetos?.(); }
    });
  }

  carregar3D().catch((e) => console.warn(e));                // adianta a vista 3D, com a página já aberta
  montarConta(ses);
}

iniciar().catch((e) => {
  console.error(e);
  erroNaTela("Erro ao abrir: " + String(e.message || e) + ". Recarregue a página; se continuar, avise o administrador.");
});
