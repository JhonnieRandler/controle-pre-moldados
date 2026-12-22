/* Controle de Pré-moldados — app da página (carregado por js/iniciar.js depois dos dados).
   Cadastro: window.PECAS (js/dados/pecas.js, gerado dos desenhos de arranjo e de forma).
   Lançamentos: window.PM.itens = { id: { id, seg, tipo, qtd, data, por, porNome, criadoEm } }, ao vivo do Firebase.
   Fabricação por contagem: cada lançamento diz quantas peças de um tipo, num segmento, foram concretadas num dia.
   (A peça individual, com posição na planta, entra com a montagem.) */
(function () {
  const P = window.PECAS, PM = window.PM, SES = window.SESSAO || {};
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fmt = (n, d = 0) => (n == null || isNaN(n) ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pct = (a, b) => (b ? (100 * a) / b : 0);
  const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const dataBR = (s) => (s ? s.split("-").reverse().join("/") : "");
  const dias = (s) => Math.round((new Date(hoje()) - new Date(s)) / 864e5);
  const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2600); };
  const FAMS = ["Capitel", "Viga", "Laje"], PLURAL = { Capitel: "Capitéis", Viga: "Vigas", Laje: "Lajes" };
  const ORDEM_SEG = ["01A", "01B", "02", "03", "04"];

  // linhas de projeto por segmento|tipo (soma se o mesmo tipo aparecer em duas fases do segmento)
  const LINHAS = new Map();
  for (const q of P.quantidades) {
    const k = `${q.seg}|${q.tipo}`, l = LINHAS.get(k);
    if (l) { l.qtd += q.qtd; if (!l.fase.includes(q.fase)) l.fase += " + " + q.fase; l.desenho += ", " + q.desenho; }
    else LINHAS.set(k, { k, seg: q.seg, tipo: q.tipo, fase: q.fase, qtd: q.qtd, desenho: q.desenho, ...P.tipos[q.tipo] });
  }
  const SEGS = ORDEM_SEG.filter((s) => [...LINHAS.values()].some((l) => l.seg === s) || P.pendentes.some((p) => p.includes(`Segmento ${s} `)));
  const ordemLinha = (a, b) => ORDEM_SEG.indexOf(a.seg) - ORDEM_SEG.indexOf(b.seg) || a.fase.localeCompare(b.fase)
    || a.tipo.localeCompare(b.tipo, "pt", { numeric: true });

  let itens = PM.itens || {}, filtro = { seg: "", fam: "" }, aba = "painel";
  const lista = () => Object.values(itens).sort((a, b) => b.data.localeCompare(a.data) || String(b.criadoEm).localeCompare(String(a.criadoEm)));
  const feitas = () => { const m = {}; for (const i of Object.values(itens)) m[`${i.seg}|${i.tipo}`] = (m[`${i.seg}|${i.tipo}`] || 0) + (+i.qtd || 0); return m; };
  const podeExcluir = (i) => PM.lanca && (PM.edicao || i.por === SES.email);

  /* ---------- painel ---------- */
  function grupo(el, opcoes, chave) {
    el.innerHTML = opcoes.map(([v, n]) => `<button data-v="${v}"${filtro[chave] === v ? ' class="on"' : ""}>${n}</button>`).join("");
    el.onclick = (ev) => { const b = ev.target.closest("button"); if (!b) return; filtro[chave] = b.dataset.v; render(); };
  }
  function renderPainel() {
    grupo($("#p-seg"), [["", "Todos os segmentos"], ...SEGS.map((s) => [s, s])], "seg");
    grupo($("#p-fam"), [["", "Todas as peças"], ...FAMS.map((f) => [f, PLURAL[f]])], "fam");
    const F = feitas();
    const ls = [...LINHAS.values()].filter((l) => (!filtro.seg || l.seg === filtro.seg) && (!filtro.fam || l.familia === filtro.fam)).sort(ordemLinha);
    const soma = (f) => ls.reduce((s, l) => s + f(l), 0);
    const tot = soma((l) => l.qtd), conc = soma((l) => Math.min(F[l.k] || 0, l.qtd));
    const pTot = soma((l) => l.qtd * (l.peso || 0)), pConc = soma((l) => Math.min(F[l.k] || 0, l.qtd) * (l.peso || 0));
    const vTot = soma((l) => l.qtd * (l.volume || 0)), vConc = soma((l) => Math.min(F[l.k] || 0, l.qtd) * (l.volume || 0));
    const desde = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10), chaves = new Set(ls.map((l) => l.k));
    const sem = Object.values(itens).filter((i) => i.data >= desde && chaves.has(`${i.seg}|${i.tipo}`));
    const semN = sem.reduce((s, i) => s + (+i.qtd || 0), 0), semP = sem.reduce((s, i) => s + (+i.qtd || 0) * (P.tipos[i.tipo]?.peso || 0), 0);
    $("#kpis").innerHTML = [
      ["Peças concretadas", `${fmt(conc)} / ${fmt(tot)}`, `${fmt(pct(conc, tot), 1)}% das peças do projeto`],
      ["Peso concretado", `${fmt(pConc)} t`, `${fmt(pct(pConc, pTot), 1)}% de ${fmt(pTot)} t`],
      ["Concreto", `${fmt(vConc)} m³`, `${fmt(pct(vConc, vTot), 1)}% de ${fmt(vTot)} m³`],
      ["Últimos 7 dias", `${fmt(semN)} peças`, `${fmt(semP, 1)} t concretadas`],
    ].map(([l, v, s]) => `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="l">${s}</div></div>`).join("");

    const semPeso = Object.entries(P.tipos).filter(([, t]) => t.peso == null).map(([k]) => k);
    const av = [
      ...P.pendentes.map((p) => `${esc(p)}.`),
      ...P.divergencias.map((d) => `${esc(d.tipo)} no segmento ${esc(d.seg)}: o arranjo diz <b>${d.arranjo}</b> e o desenho de forma (${esc(d.desenhoForma)}) diz ${d.forma}. Vale o arranjo.`),
      semPeso.length ? `Sem desenho de forma na pasta (peso e volume fora da soma): ${semPeso.map(esc).join(", ")}.` : "",
    ].filter(Boolean);
    $("#avisos").innerHTML = av.length ? `<div class="info"><b>Projeto</b> (gerado em ${dataBR(P.gerado)} dos desenhos ${esc([...new Set(P.quantidades.map((q) => q.desenho))].join(", "))}):<ul style="margin:4px 0 0;padding-left:18px">${av.map((a) => `<li>${a}</li>`).join("")}</ul></div>` : "";

    // por segmento × família
    const cel = (a, b) => (b ? `<td class="num cel-bar">${fmt(a)} / ${fmt(b)}<div class="bar"><i style="width:${pct(a, b)}%;background:var(--ok)"></i></div></td>` : `<td class="num muted">—</td>`);
    const todas = [...LINHAS.values()];
    const linhaSeg = (seg) => {
      const d = FAMS.map((f) => todas.filter((l) => l.seg === seg && l.familia === f));
      const c = (arr) => arr.reduce((s, l) => s + Math.min(F[l.k] || 0, l.qtd), 0), t = (arr) => arr.reduce((s, l) => s + l.qtd, 0);
      const all = d.flat();
      return `<tr${t(all) ? "" : ' class="zero"'}><td><b>${seg}</b>${t(all) ? "" : ' <span class="pill todo">projeto não emitido</span>'}</td>${d.map((arr) => cel(c(arr), t(arr))).join("")}${cel(c(all), t(all))}</tr>`;
    };
    $("#t-resumo").innerHTML = `<table><thead><tr><th>Segmento</th>${FAMS.map((f) => `<th class="num">${PLURAL[f]}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>${SEGS.map(linhaSeg).join("")}</tbody></table>`;

    // por tipo
    $("#t-tipos").innerHTML = `<thead><tr><th>Seg.</th><th>Fase</th><th>Tipo</th><th>Família</th><th class="num">Peso un. (t)</th><th class="num">Projeto</th><th class="num">Concretadas</th><th class="num">Faltam</th><th></th><th>Arranjo</th><th>Forma</th><th class="so-lanca"></th></tr></thead><tbody>`
      + ls.map((l) => {
        const c = F[l.k] || 0, f = l.qtd - c;
        return `<tr><td>${l.seg}</td><td>${esc(l.fase)}</td><td><b>${esc(l.tipo)}</b></td><td>${l.familia}</td><td class="num">${fmt(l.peso, 2)}</td><td class="num">${fmt(l.qtd)}</td>
          <td class="num">${fmt(c)}</td><td class="num">${f < 0 ? `<span class="pill bad" title="Mais lançamentos do que o projeto">${fmt(f)}</span>` : fmt(f)}</td>
          <td class="cel-bar"><div class="bar"><i style="width:${Math.min(100, pct(c, l.qtd))}%;background:var(--ok)"></i></div></td>
          <td class="muted">${esc(l.desenho)}</td><td class="muted">${esc(l.forma || "—")}</td>
          <td class="so-lanca">${f > 0 ? `<button class="btn sec sm" data-lancar="${esc(l.k)}">Lançar</button>` : ""}</td></tr>`;
      }).join("") + "</tbody>";
  }
  $("#t-tipos").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-lancar]"); if (!b) return;
    const [seg, tipo] = b.dataset.lancar.split("|");
    irPara("lancar"); const f = $("#f-lanc"); f.seg.value = seg; preencherTipos(); f.tipo.value = tipo; atualizarResta(); f.qtd.focus();
  });

  /* ---------- lançar ---------- */
  const f = $("#f-lanc");
  f.data.value = hoje(); f.data.max = hoje();
  f.seg.innerHTML = SEGS.filter((s) => [...LINHAS.values()].some((l) => l.seg === s)).map((s) => `<option>${s}</option>`).join("");
  function preencherTipos() {
    const F = feitas(), atual = f.tipo.value;
    f.tipo.innerHTML = [...LINHAS.values()].filter((l) => l.seg === f.seg.value).sort(ordemLinha)
      .map((l) => `<option value="${esc(l.tipo)}">${esc(l.tipo)} · ${l.familia} · faltam ${fmt(l.qtd - (F[l.k] || 0))}</option>`).join("");
    if ([...f.tipo.options].some((o) => o.value === atual)) f.tipo.value = atual;
  }
  const resta = () => { const l = LINHAS.get(`${f.seg.value}|${f.tipo.value}`); return l ? l.qtd - (feitas()[l.k] || 0) : 0; };
  function atualizarResta() { const r = resta(); f.qtd.max = Math.max(r, 0); $("#l-resta").textContent = r > 0 ? `Faltam ${fmt(r)} no projeto` : "Todas as peças deste tipo já foram lançadas"; }
  f.seg.onchange = () => { preencherTipos(); atualizarResta(); };
  f.tipo.onchange = atualizarResta;
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const qtd = Math.floor(+f.qtd.value), r = resta();
    if (!(qtd >= 1)) return toast("Informe a quantidade.");
    if (qtd > r) return toast(`O projeto tem só mais ${fmt(Math.max(r, 0))} peça(s) ${f.tipo.value} no segmento ${f.seg.value}.`);
    if (f.data.value > hoje()) return toast("A data não pode ser futura.");
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = { id, seg: f.seg.value, tipo: f.tipo.value, qtd, data: f.data.value, por: SES.email || null, porNome: PM.autor.nome || null, criadoEm: new Date().toISOString() };
    const b = f.querySelector("button"); b.disabled = true;
    try { await PM.gravar(id, novo, null); itens = { ...itens, [id]: novo }; f.qtd.value = ""; toast(`Lançado: ${qtd} × ${novo.tipo} (${novo.seg}).`); render(); }
    catch (e) { console.error(e); toast(e.code === "permission-denied" ? "Sem permissão para lançar pré-moldados." : "Não gravou: " + (e.message || e)); }
    finally { b.disabled = false; }
  };

  /* ---------- lançamentos ---------- */
  const tabelaLanc = (arr, comExcluir = true) => `<thead><tr><th>Concretagem</th><th>Seg.</th><th>Tipo</th><th class="num">Peças</th><th class="num">Peso (t)</th><th class="num">Idade (dias)</th><th>Lançado por</th><th>Em</th>${comExcluir ? "<th></th>" : ""}</tr></thead><tbody>`
    + (arr.length ? arr.map((i) => `<tr><td>${dataBR(i.data)}</td><td>${esc(i.seg)}</td><td><b>${esc(i.tipo)}</b></td><td class="num">${fmt(+i.qtd)}</td>
      <td class="num">${fmt((+i.qtd) * (P.tipos[i.tipo]?.peso || 0), 1)}</td><td class="num">${fmt(dias(i.data))}</td>
      <td>${esc(i.porNome || i.por || "—")}</td><td class="muted">${i.criadoEm ? new Date(i.criadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""}</td>
      ${comExcluir ? `<td>${podeExcluir(i) ? `<button class="btn danger sm" data-excluir="${esc(i.id)}">Excluir</button>` : ""}</td>` : ""}</tr>`).join("")
      : `<tr><td colspan="9" class="muted">Nenhum lançamento.</td></tr>`) + "</tbody>";
  function renderLanc() {
    const sel = $("#l-seg"), v = sel.value;
    sel.innerHTML = `<option value="">Todos os segmentos</option>` + SEGS.map((s) => `<option${s === v ? " selected" : ""}>${s}</option>`).join("");
    const de = $("#l-de").value, ate = $("#l-ate").value;
    const arr = lista().filter((i) => (!v || i.seg === v) && (!de || i.data >= de) && (!ate || i.data <= ate));
    $("#l-count").textContent = `${arr.length} lançamento(s) · ${fmt(arr.reduce((s, i) => s + (+i.qtd || 0), 0))} peças`;
    $("#t-lanc").innerHTML = tabelaLanc(arr);
    $("#t-hoje").innerHTML = tabelaLanc(lista().filter((i) => (i.criadoEm || "").slice(0, 10) === new Date().toISOString().slice(0, 10) || i.data === hoje()));
  }
  ["#l-seg", "#l-de", "#l-ate"].forEach((s) => $(s).addEventListener("change", renderLanc));
  document.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-excluir]"); if (!b) return;
    const i = itens[b.dataset.excluir]; if (!i || !podeExcluir(i)) return;
    if (!confirm(`Excluir o lançamento de ${i.qtd} × ${i.tipo} (segmento ${i.seg}, concretagem ${dataBR(i.data)})? Fica registrado no histórico.`)) return;
    b.disabled = true;
    try { await PM.gravar(i.id, null, i); const n = { ...itens }; delete n[i.id]; itens = n; toast("Lançamento excluído."); render(); }
    catch (e) { console.error(e); toast("Não excluiu: " + (e.code || e.message || e)); b.disabled = false; }
  });

  /* ---------- histórico (Gestão e admin) ---------- */
  async function renderHist() {
    const t = $("#t-hist"); t.innerHTML = `<tbody><tr><td class="muted">Carregando…</td></tr></tbody>`;
    try {
      const h = await PM.E.historico();
      const desc = (j) => { if (!j) return "—"; try { const x = JSON.parse(j); return `${x.qtd} × ${esc(x.tipo)} · ${esc(x.seg)} · ${dataBR(x.data)}`; } catch (e) { return "—"; } };
      t.innerHTML = `<thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Antes</th><th>Depois</th></tr></thead><tbody>`
        + (h.length ? h.map((l) => `<tr><td>${l.em ? l.em.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""}</td><td>${esc(l.porNome || l.por || "—")}</td>
          <td><span class="pill ${l.acao === "excluir" ? "bad" : l.acao === "criar" ? "ok" : "run"}">${esc(l.acao)}</span></td><td>${desc(l.antes)}</td><td>${desc(l.depois)}</td></tr>`).join("")
          : `<tr><td colspan="5" class="muted">Nenhuma alteração ainda.</td></tr>`) + "</tbody>";
    } catch (e) { t.innerHTML = `<tbody><tr><td class="muted">Não foi possível ler o histórico (${esc(e.code || e.message)}).</td></tr></tbody>`; }
  }

  /* ---------- abas, tema e atualização ao vivo ---------- */
  function irPara(nome) {
    aba = nome;
    document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === nome));
    document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("on", s.id === "tab-" + nome));
    if (nome === "hist") renderHist();
  }
  $("#nav").onclick = (ev) => { const b = ev.target.closest("button[data-tab]"); if (b) irPara(b.dataset.tab); };
  $("#btnTema").onclick = () => {
    const el = document.documentElement, escuro = el.dataset.theme ? el.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    el.dataset.theme = escuro ? "light" : "dark";
    try { localStorage.setItem("dragagem.tema", el.dataset.theme); } catch (e) {}
  };
  function renderFonte() {
    const ult = lista().map((i) => i.criadoEm).filter(Boolean).sort().pop();
    const tot = [...LINHAS.values()].reduce((s, l) => s + l.qtd, 0);
    $("#fonte").textContent = [`${fmt(tot)} peças nos arranjos emitidos`, `${Object.keys(itens).length} lançamentos`,
      ult ? `último em ${new Date(ult).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : "nenhuma peça concretada ainda"].join(" · ");
  }
  function render() { renderFonte(); renderPainel(); preencherTipos(); atualizarResta(); renderLanc(); }
  window.aoAtualizar = (novo) => { itens = novo; render(); if (aba === "hist") renderHist(); };
  render();
})();
