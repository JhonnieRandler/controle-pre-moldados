"""Gera js/dados/planta.js (contorno de cada pré-moldado na planta) a partir dos DWGs de ARRANJO.

Como funciona:
  1. converte o DWG mais recente de cada arranjo para DXF (ODA File Converter, numa pasta temporária);
  2. cada rótulo "PM-xxx" (camada S-BEAM-IDEN, exportação do Revit) é uma peça. O contorno vem, de preferência,
     do bloco do Revit da peça (camada S-BEAM, nome do bloco com o tipo, "Laje_Retangular - PM-201-..."): o bloco
     do mesmo tipo que contém o rótulo ou, se o rótulo está fora, o mais próximo (até 5 m). Peça desenhada em
     linhas soltas, sem bloco: o menor polígono das linhas que contém o rótulo, ou o polígono livre mais próximo;
  3. cada vista é levada para UTM por uma transformação afim ajustada nos cruzamentos dos eixos (bolhas
     "12" × "C") com as estacas metálicas "12-C" do cadastro (estacas/js/dados/cadastro.js);
  4. tudo vai para o sistema da planta: origem e ângulo do cais (u ao longo, v através), em metros.
O script confere a quantidade de peças por segmento e tipo com js/dados/pecas.js (tabela do arranjo).

Uso:  python ferramentas/gerar_planta.py          (precisa de ezdxf, shapely, numpy e do ODA File Converter)
"""
import glob, json, math, os, re, shutil, subprocess, sys, tempfile, collections
import numpy as np
import ezdxf
from shapely.geometry import LineString, MultiPoint, Point, Polygon
from shapely.ops import polygonize, unary_union
from shapely.affinity import translate
from shapely.strtree import STRtree

AQUI = os.path.dirname(os.path.abspath(__file__))
PASTA = os.path.expanduser(r"~/CONSORCIO IRMA SANTA DULCE/OTF3 - TECNICA/ENGENHARIA/PROJETOS/"
                           r"02. PROJETOS EXECUTIVOS - EXE/01. CIVIL/04. SUPERESTRUTURA")
ODA = glob.glob(r"C:/Program Files/ODA/ODAFileConverter*/ODAFileConverter.exe")
CADASTRO = os.path.join(AQUI, "..", "..", "estacas", "js", "dados", "cadastro.js")
PECAS = os.path.join(AQUI, "..", "js", "dados", "pecas.js")
SAIDA = os.path.join(AQUI, "..", "js", "dados", "planta.js")
FUNDO = os.path.join(AQUI, "..", "js", "dados", "fundo.js")
ARRANJOS = {"00015": ("01A", "1ª fase"), "00016": ("01A", "2ª fase"), "00017": ("01A", "3ª fase"),
            "00018": ("01B", "1ª fase"), "00019": ("01B", "2ª fase"), "00020": ("02", "1ª fase"), "00021": ("02", "2ª fase"),
            "00022": ("03", "1ª fase"), "00023": ("03", "2ª fase"),
            "00202": ("04", "1ª fase"), "00203": ("04", "2ª fase"), "00204": ("04", "3ª fase"), "00205": ("04", "3ª fase")}
# segmento 03 sem executivo emitido: as peças vêm dos arranjos do projeto BÁSICO (outra tipologia: PM-U, PM-LAJE...)
PASTA_BSC = os.path.join(PASTA, "..", "..", "..", "01. PROJETOS BÁSICOS", "01. CIVIL", "02. SUPERESTRUTURA")
BASICO_03 = {"ARJ-00008": "1ª etapa (básico)", "ARJ-00009": "2ª etapa (básico)", "ARJ-00010": "3ª etapa (básico)"}
# situação de cada desenho: controle de projetos da engenharia (emissão do consórcio, análise Wosniak e Planave)
PASTA_CTRL = os.path.join(PASTA, "..", "..", "..", "06. CONTROLES", "02. CONTROLE DE DOCUMENTOS")
RAIO = 5000          # mm: rótulo fora da peça
GAP_VISTA = 30000    # mm: separação entre vistas da mesma folha


def dwg_de(n):
    l = [f for f in glob.glob(os.path.join(PASTA, f"WS-F3-CON-ENG-GEN-CIV-DWG-{n}-*")) if f.lower().endswith(".dwg")]
    return max(l, key=os.path.getmtime) if l else None


def dwg_basico(n):
    l = [f for f in glob.glob(os.path.join(PASTA_BSC, f"WS-F3-CON-ENG-BSC-CIV-{n}-*")) if f.lower().endswith(".dwg")]
    return max(l, key=os.path.getmtime) if l else None


def familia_basico(nome):
    return "Capitel" if "CAPITEL" in nome else "Viga" if re.match(r"PM-[UJ] ", nome) else "Laje"


def pecas_basico_03(arqs, EST):
    """Peças do segmento 03 pelos arranjos do básico: cada peça é um bloco com o nome do tipo ("PM-U 06"),
    às vezes dentro de blocos anônimos (fileiras). Amarre: afim dos capitéis sobre as estacas "49-B"... do cadastro,
    com o nome de cada capitel tirado das bolhas da malha (números em cima, letras à esquerda)."""
    def folhas(e):
        for v in e.virtual_entities():
            if v.dxftype() != "INSERT": continue
            if v.dxf.name.startswith("*"): yield from folhas(v)
            else: yield v
    def contorno(e):
        ls = []
        for v in e.virtual_entities():
            if v.dxftype() == "INSERT":
                c = contorno(v)
                if c is not None: ls.append(c.exterior)
            else: ls += [LineString(q) for q in segs(v)]
        if not ls: return None
        fs = [f for f in polygonize(unary_union(ls)) if f.area > 1e3]
        if not fs: return None
        u = unary_union(fs)
        return Polygon(max(getattr(u, "geoms", [u]), key=lambda q: q.area).exterior)
    vistos, pecas, nums, lets = set(), [], {}, {}
    for arq, fase in arqs:
        msp = ezdxf.readfile(arq).modelspace()
        for t in msp.query("TEXT"):
            x = t.dxf.text.strip()
            if re.fullmatch(r"\d{2}", x): nums[x] = t.dxf.insert.x
            elif re.fullmatch(r"[A-Z]", x): lets[x] = t.dxf.insert.y
        for e in msp.query("INSERT"):
            if e.dxf.name.startswith("EXE-EST"): continue
            for f in ([e] if not e.dxf.name.startswith("*") else folhas(e)):
                if not f.dxf.name.startswith("PM-"): continue
                g = contorno(f)
                if g is None: continue
                k = (f.dxf.name, round(g.centroid.x / 10), round(g.centroid.y / 10))
                if k in vistos: continue          # a 3ª etapa repete as peças das anteriores
                vistos.add(k); pecas.append({"seg": "03", "fase": fase, "tipo": f.dxf.name, "familia": familia_basico(f.dxf.name), "basico": True, "g": g})
    utm = {r[1]: (float(r[5]), float(r[6])) for r in EST if r[0] == "03" and r[5]}
    A, B = [], []
    for p in pecas:
        if p["familia"] != "Capitel": continue
        c = p["g"].centroid
        nome = f"{min(nums, key=lambda n: abs(nums[n] - c.x))}-{min(lets, key=lambda l: abs(lets[l] - c.y))}"
        if nome in utm: A.append([c.x, c.y, 1]); B.append(utm[nome])
    if len(A) < 6: print("  segmento 03 (básico): capitéis sem estaca para amarrar"); return []
    A, B = np.array(A), np.array(B); M, *_ = np.linalg.lstsq(A, B, rcond=None)
    ERROS["03"] = float(np.hypot(*(A @ M - B).T).max())
    for p in pecas: p["utm"] = [tuple(np.array([x, y, 1]) @ M) for x, y in p.pop("g").exterior.coords[:-1]]
    print(f"  segmento 03 (básico): {len(pecas)} peças, amarradas em {len(A)} capitéis, erro máx. {ERROS['03']:.2f} m")
    return pecas


def situacao_controle():
    """número do desenho -> {situacao, rev, wos, pln, data} pelo CONTROLE DE PROJETOS EXE mais recente (aba RESUMO).
    situacao: LIBERADO (Planave liberou para construção), SEM OBJEÇÕES (revisão final sem objeções, falta a emissão
    para construção), REJEITADO (Planave rejeitou ou Wosniak não aprovou), EM ANÁLISE (emitido, sem retorno), PENDENTE"""
    import openpyxl
    l = glob.glob(os.path.join(PASTA_CTRL, "CONTROLE DE PROJETOS EXE*.xlsx"))
    if not l: return {}
    ws = openpyxl.load_workbook(max(l, key=os.path.getmtime), read_only=True, data_only=True)["RESUMO"]
    out = {}
    for r in ws.iter_rows(min_row=4, values_only=True):
        m = re.search(r"CIV-DWG-(\d{5})$", str(r[1] or "").strip())
        if not m: continue
        csd, wos, pln = str(r[5] or ""), str(r[12] or ""), str(r[18] or "")
        sit = ("PENDENTE" if csd == "PENDENTE" else "LIBERADO" if "LIBERADO" in pln else "REJEITADO" if pln == "REJEITADO" or wos == "NAP"
               else "SEM OBJEÇÕES" if "SEM OBJE" in pln else "EM ANÁLISE")
        d = r[19]; d = d.strftime("%d/%m/%Y") if hasattr(d, "strftime") else str(d or "")
        out[m[1]] = {"situacao": sit, "rev": str(r[6] or ""), "wos": wos, "pln": pln, "data": d, "titulo": str(r[2] or "")}
    return out


def apoios(pecas, est):
    """Em que cada peça do executivo apoia (dependência da montagem): capitel -> estacas sob ele ("seg|nome", o id do
    controle de estacas); viga -> capitéis; pré-laje -> vigas e capitéis. Apoio = encostar (folga até 15 cm) ao longo de ~0,7 m de borda."""
    fam = lambda p: p.get("familia") or ("Capitel" if int(re.search(r"\d+", p["tipo"])[0]) < 100 else "Viga" if int(re.search(r"\d+", p["tipo"])[0]) < 200 else "Laje")
    exe = [p for p in pecas if not p.get("basico")]
    pol = {p["id"]: Polygon(p["pts"]).buffer(0) for p in exe}
    debaixo = {"Viga": ("Capitel",), "Laje": ("Capitel", "Viga")}
    for p in exe:
        f, g = fam(p), pol[p["id"]]
        if f == "Capitel":
            a = [f"{e[0]}|{e[1]}" for e in est if g.buffer(0.3).contains(Point(e[3], e[4]))]
        else:
            # a peça de cima encosta na de baixo (o arranjo desenha a pré-laje ao lado da viga, com folga de alguns cm):
            # vale contato de 15 cm ao longo de pelo menos ~0,7 m de borda; canto que só encosta não conta
            gb = g.buffer(0.15)
            a = [q["id"] for q in exe if fam(q) in debaixo[f] and pol[q["id"]].intersects(gb) and pol[q["id"]].intersection(gb).area > 0.1]
            if not a:   # cortinas e peças de borda: presas pelo concreto in loco às vigas e capitéis a até 1,2 m
                g1 = g.buffer(1.2)
                a = [q["id"] for q in exe if fam(q) in debaixo[f] and pol[q["id"]].intersects(g1) and pol[q["id"]].intersection(g1).area > 0.2]
        if a: p["apoio"] = a
    n = collections.Counter(fam(p) for p in exe if not p.get("apoio"))
    if n: print("  peças sem apoio encontrado:", dict(n))


GRAVIDADE = ["LIBERADO", "SEM OBJEÇÕES", "EM ANÁLISE", "PENDENTE", "REJEITADO"]   # pior por último


def liberacao(ctrl, projetos, pecas):
    """Situação de cada segmento|tipo para fabricar: o PIOR entre arranjo, forma e armadura.
    Forma: o desenho do quadro de quantitativo (pecas.js). Armadura: os PM do título no controle e, nos "EXTRA",
    os do PDF ("ARMADURA - PLANTA DO PM-222"). Segmento 04 tem formas e armaduras próprias (DWG-00208 a 00225)."""
    import fitz
    tipos = json.loads(open(PECAS, encoding="utf-8").read().split("window.PECAS = ", 1)[1].rstrip().rstrip(";"))["tipos"]
    pm = lambda t: {f"PM-{int(n):02d}" if int(n) < 100 else f"PM-{int(n)}" for n in re.findall(r"PM\s*-?\s*(\d{2,3})", t.upper())}
    arm, seg4 = collections.defaultdict(list), {"forma": [], "armadura": []}
    for n, c in ctrl.items():
        t = c["titulo"].upper()
        if "PRÉ-MOLDADO" not in t and "PRE-MOLDADO" not in t: continue
        if re.search(r"SEGMENTO 0?4\b", t):
            if "FORMA" in t: seg4["forma"].append(n)
            elif "ARMADURA" in t: seg4["armadura"].append(n)
            continue
        if "ARMADURA" not in t: continue
        ts = pm(t.split("ARMADURA", 1)[1])
        l = [f for f in glob.glob(os.path.join(PASTA, f"WS-F3-CON-ENG-GEN-CIV-DWG-{n}-*")) if f.lower().endswith(".pdf")]
        if l:
            txt = " ".join(pg.get_text() for pg in fitz.open(max(l, key=os.path.getmtime))).upper()
            ts |= pm(" ".join(re.findall(r"(?:PLANTA|SEÇÃO TÍPICA|SECAO TIPICA) DO PM\s*-?\s*\d{2,3}", txt)))
        for x in ts: arm[x].append(n)
    doc = lambda papel, n: {"papel": papel, "dwg": f"DWG-{n}", **{k: v for k, v in ctrl.get(n, {"situacao": "PENDENTE"}).items() if k != "titulo"}}
    grupo = lambda papel, ns: {"papel": papel, "dwg": f"DWG-{ns[0]} a {ns[-1][-3:]}", "situacao": max((ctrl.get(n, {}).get("situacao", "PENDENTE") for n in ns), key=GRAVIDADE.index)} if ns else {"papel": papel, "dwg": "—", "situacao": "PENDENTE"}
    out = {}
    for seg, tipo in sorted({(p["seg"], p["tipo"]) for p in pecas if not p.get("basico")}):
        docs = [{**{k: v for k, v in q.items() if k not in ("seg", "fase")}, "papel": "Arranjo"} for q in projetos
                if q["seg"] == seg and any(p["seg"] == seg and p["tipo"] == tipo and p["fase"] == q["fase"] for p in pecas)]
        base = re.sub(r"[A-Z]$", "", tipo)
        if seg == "04": docs += [grupo("Forma", sorted(seg4["forma"])), grupo("Armadura", sorted(seg4["armadura"]))]
        else:
            f = (tipos.get(tipo) or tipos.get(base) or {}).get("forma")
            docs.append(doc("Forma", re.search(r"DWG-(\d+)", f)[1]) if f else {"papel": "Forma", "dwg": "não identificada", "situacao": "PENDENTE"})
            ns = sorted(set(arm.get(tipo, []) + arm.get(base, [])))
            docs += [doc("Armadura", n) for n in ns] or [{"papel": "Armadura", "dwg": "não identificada", "situacao": "PENDENTE"}]
        out[f"{seg}|{tipo}"] = {"sit": max((d["situacao"] for d in docs), key=GRAVIDADE.index), "docs": docs}
    sem = sorted(k for k, v in out.items() if any(d["dwg"] == "não identificada" for d in v["docs"]))
    if sem: print("  sem forma ou armadura identificada:", ", ".join(sem))
    return out


def converter(dwgs, tmp):
    ent, sai = os.path.join(tmp, "dwg"), os.path.join(tmp, "dxf")
    os.makedirs(ent); os.makedirs(sai)
    for f in dwgs: shutil.copy(f, ent)
    subprocess.run([ODA[0], ent, sai, "ACAD2018", "DXF", "0", "1", "*.dwg"], check=True)
    return {os.path.splitext(os.path.basename(f))[0].upper(): f for f in glob.glob(os.path.join(sai, "*.dxf"))}


def estacas():
    linhas = open(CADASTRO, encoding="utf-8").read().split("`")[1].strip().splitlines()[1:]
    return [r.split(";") for r in linhas]


def segs(e):
    """linhas da entidade em mm, arredondadas ao milímetro: a exportação do Revit deixa pontas que não se tocam por
    frações de mm, e o contorno da peça não fecharia"""
    t = e.dxftype()
    if t == "LINE": pts = [(e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y)]
    elif t in ("ARC", "CIRCLE", "LWPOLYLINE", "POLYLINE", "ELLIPSE", "SPLINE"):
        try: pts = [(p[0], p[1]) for p in ezdxf.path.make_path(e).flattening(20)]
        except Exception: return []
    else: return []
    pts = [(round(x), round(y)) for x, y in pts]
    return [pts] if len(set(pts)) > 1 else []


def contorno_bloco(ins):
    """contorno de um bloco de peça: as faces fechadas das suas linhas, unidas; sem face fechada (lado
    compartilhado com a vizinha não desenhado), a envoltória convexa"""
    ss = []
    for v in ins.virtual_entities(): ss += segs(v)
    if not ss: return None
    fs = [f for f in polygonize(unary_union([LineString(q) for q in ss])) if f.area > 1e4]
    if not fs: return MultiPoint([q for l in ss for q in l]).convex_hull   # shortcut: peça em L aberta sairia cheia; até hoje só retângulos abertos
    u = unary_union(fs)
    return Polygon(max(getattr(u, "geoms", [u]), key=lambda q: q.area).exterior)


def casar_blocos(vista, bl, usados, so_dentro):
    """rótulo -> bloco do mesmo tipo, cada bloco uma vez só. so_dentro: só o bloco que contém o rótulo; senão, o mais
    próximo (até RAIO), do par mais perto para o mais longe. Devolve (casados, rótulos que sobraram)"""
    res, sobra, pares = [], [], []
    for t, p in vista:
        pt = Point(p); c = [i for i, (tt, g) in enumerate(bl) if tt == t and i not in usados and g.contains(pt)]
        if c: i = min(c, key=lambda i: bl[i][1].area); usados.add(i); res.append((t, bl[i][1]))
        else: sobra.append((t, p))
    if so_dentro: return res, sobra
    for k, (t, p) in enumerate(sobra):
        pt = Point(p)
        pares += [(g.distance(pt), k, i) for i, (tt, g) in enumerate(bl) if tt == t and i not in usados and g.distance(pt) < RAIO]
    feitos = set()
    for d, k, i in sorted(pares):
        if k in feitos or i in usados: continue
        feitos.add(k); usados.add(i); res.append((sobra[k][0], bl[i][1]))
    return res, [r for k, r in enumerate(sobra) if k not in feitos]


def vistas_de(rot):
    """agrupa os rótulos por vista (faixas de x separadas por mais de GAP_VISTA)"""
    rot = sorted(rot, key=lambda r: r[1][0]); grupos = [[rot[0]]]
    for r in rot[1:]:
        (grupos[-1].append(r) if r[1][0] - grupos[-1][-1][1][0] < GAP_VISTA else grupos.append([r]))
    return grupos


def grade(msp, faixas, k):
    """eixos da vista k: bolha -> ("x", posição) para eixo vertical ou ("y", posição) para linha horizontal.
    Bolhas e linhas de eixo vão para a vista mais próxima em x; eixo inclinado (sem par ortogonal) fica fora."""
    perto = lambda x: min(range(len(faixas)), key=lambda i: 0 if faixas[i][0] <= x <= faixas[i][1] else min(abs(x - faixas[i][0]), abs(x - faixas[i][1])))
    ls = []
    for l in msp.query('LINE[layer=="S-GRID"]'):
        a, b = l.dxf.start, l.dxf.end
        if abs(a.x - b.x) < 1: ls.append(("x", a.x, a.x))
        elif abs(a.y - b.y) < 1: ls.append(("y", a.y, (a.x + b.x) / 2))
    ls = [l for l in ls if perto(l[2]) == k]
    g = {}
    for e in msp.query('MTEXT[layer=="S-GRID-IDEN"]'):
        t, p = e.plain_text().strip(), e.dxf.insert
        if perto(p.x) != k or not ls: continue
        o, v, _ = min(ls, key=lambda l: abs(l[1] - (p.x if l[0] == "x" else p.y)))
        if abs(v - (p.x if o == "x" else p.y)) < 1500: g[t] = (o, v)
    return g


def afim(g, seg, EST):
    """desenho (x, y) -> UTM: transformação afim ajustada nos cruzamentos dos eixos com as estacas "12-C" do segmento"""
    A, B = [], []
    for r in EST:
        m = re.match(r"^(-?\d+)-([A-Z])$", r[1])     # só as estacas no cruzamento exato (0-C1, 0-C2 ficam fora)
        if r[0] != seg or r[2] != "METALICA" or not m or m[1] not in g or m[2] not in g: continue
        (o1, v1), (o2, v2) = g[m[1]], g[m[2]]
        if o1 == o2: continue
        x, y = (v1, v2) if o1 == "x" else (v2, v1)
        A.append([x, y, 1]); B.append([float(r[5]), float(r[6])])
    if len(A) < 3: return None, len(A), None
    A, B = np.array(A), np.array(B)
    M, *_ = np.linalg.lstsq(A, B, rcond=None)
    return M, len(A), float(np.abs(A @ M - B).max())


def pecas_do_desenho(arq, seg, fase, EST, rotulo):
    msp = ezdxf.readfile(arq).modelspace()
    rot = [(re.sub(r"\s", "", e.plain_text()), (e.dxf.insert.x, e.dxf.insert.y)) for e in msp.query('MTEXT[layer=="S-BEAM-IDEN"]')]
    rot = [r for r in rot if re.fullmatch(r"PM-\d+[A-Z]?", r[0])]
    lin_, blocos = [], []
    for e in msp:
        if e.dxf.layer != "S-BEAM": continue
        for v in (e.virtual_entities() if e.dxftype() == "INSERT" else [e]): lin_ += segs(v)
        m = re.search(r"\b(PM-\d+[A-Z]?)-", e.dxf.name) if e.dxftype() == "INSERT" else None
        if m and (g := contorno_bloco(e)) is not None and g.area > 2e5: blocos.append((m[1], g))
    out = []
    vistas = vistas_de(rot)
    faixas = [(min(r[1][0] for r in v), max(r[1][0] for r in v)) for v in vistas]
    for k, vista in enumerate(vistas):
        x0, x1 = faixas[k][0] - 20000, faixas[k][1] + 20000
        g = grade(msp, faixas, k)
        M, n, erro = afim(g, seg, EST)
        if M is None: sys.exit(f"{rotulo}: vista sem eixos/estacas para amarrar ({n} pontos)")
        ERROS[seg] = max(ERROS.get(seg, 0), erro)
        ys = [v for o, v in g.values() if o == "y"]
        for nome, (o, v) in g.items():                 # linhas de eixo numerado do desenho, para a malha da planta
            if o == "x" and ys: EIXOS_DESENHO.append([seg, nome, [tuple(np.array([v, y, 1]) @ M) for y in (min(ys), max(ys))]])
        # ordem: bloco que contém o rótulo; face solta que contém o rótulo; bloco mais próximo; face solta mais próxima.
        # Os desenhos trazem, de contexto e sem rótulo, peças do segmento vizinho: o rótulo fora da peça só procura
        # longe depois que as peças que contêm rótulo já foram tiradas
        bl, usados_b = [b for b in blocos if x0 <= b[1].centroid.x <= x1], set()
        res_b, resto = casar_blocos(vista, bl, usados_b, True)
        ocupado = unary_union([g for t, g in bl]) if bl else Polygon()   # faces dentro de bloco (inclusive de contexto) não são peça solta
        ls = [LineString(s) for s in lin_ if x0 <= s[0][0] <= x1]
        polys = [p for p in polygonize(unary_union(ls)) if 2e5 < p.area < 3e7 and not ocupado.contains(p.representative_point())]
        tree, usados, res, fora = STRtree(polys), set(), [], []
        for t, p in resto:
            pt = Point(p); c = [i for i in tree.query(pt) if polys[i].contains(pt) and i not in usados]
            if c:
                i = min(c, key=lambda i: polys[i].area)
                # rótulo caiu no dente recortado da peça vizinha da junta (PM-221 na junta 24/25): vale a peça sem rótulo
                # colada a ele (até 40 cm), maior que o dente
                if polys[i].area < 2.5e6 and len(polys[i].exterior.coords) > 6:
                    viz = [j for j in tree.query(pt.buffer(400)) if j not in usados and j != i and polys[j].area > 2 * polys[i].area
                           and polys[j].distance(pt) < 400 and not any(polys[j].contains(Point(r)) for tt, r in vista)]
                    if viz: i = min(viz, key=lambda j: polys[j].distance(pt))
                res.append((t, i)); usados.add(i)
            else: fora.append((t, p))
        perto, sem = casar_blocos(fora, bl, usados_b, False)
        res_b += perto
        orfaos, comps = [], None
        for t, p in sem:
            pt = Point(p); c = [i for i in tree.query(pt.buffer(RAIO)) if i not in usados and polys[i].distance(pt) < RAIO]
            if not c: orfaos.append((t, p)); continue
            i = min(c, key=lambda i: polys[i].centroid.distance(pt)); res.append((t, i)); usados.add(i)   # pelo centro: rótulo na beira da peça não pega a vizinha comprida
            # peça solta feita de várias faces (capitel duplo PM-04): vale o conjunto das faces ligadas, se ele for uma
            # peça só (até 30 m², sem grande vazio dentro; furos dos pinos são pequenos) e não tiver outro rótulo
            if comps is None: comps = list(getattr(u := unary_union(polys), "geoms", [u]))
            cp = next((q for q in comps if q.contains(polys[i].representative_point())), None)
            if (cp is not None and cp.area < 3e7 and Polygon(cp.exterior).area < 1.5 * cp.area
                    and cp.minimum_rotated_rectangle.area < 1.15 * Polygon(cp.exterior).area   # retangular: não junta peças de contexto vizinhas
                    and not any(cp.contains(Point(r)) for tt, r in vista if (tt, r) != (t, p))):
                polys[i] = Polygon(cp.exterior)
        # rótulo sem nenhum contorno fechado por perto (linha faltando no desenho): usa o contorno de uma peça do mesmo
        # tipo nesta vista, posto onde está o rótulo (mesmo afastamento rótulo -> peça das outras)
        modelo = {}
        rot_de = {}
        for t, p in vista: rot_de.setdefault(t, []).append(p)
        for t, g in [(t, polys[i]) for t, i in res] + res_b:
            if t in modelo: continue
            ps_ = [q for q in rot_de[t] if g.contains(Point(q))]
            if ps_: modelo[t] = (g, ps_[0])
        for t, p in orfaos:
            if t not in modelo:      # nenhum do mesmo tipo: usa a peça da mesma coluna de rótulos (fim de segmento, PM-230 ao lado do PM-228)
                col = [(g, q) for g, q in modelo.values() if abs(q[0] - p[0]) < 50]
                if not col: print(f"    {rotulo}: sem contorno para {t} em ({p[0]:.0f}, {p[1]:.0f})"); continue
                modelo[t] = col[0]
            g, q = modelo[t]; polys.append(translate(g, p[0] - q[0], p[1] - q[1])); res.append((t, len(polys) - 1))
            print(f"    {rotulo}: {t} em ({p[0]:.0f}, {p[1]:.0f}) sem linha fechada no desenho; usado o contorno de uma peça igual da vista")
        for t, i in res:
            # contorno real, no desenho (onde as peças são ortogonais): tira rebarbas finas (< 10 cm) da junção com as
            # peças vizinhas e pontos alinhados; nada de retângulo aproximado, que gira a peça
            g = polys[i]; o = g.buffer(-50, join_style=2).buffer(50, join_style=2)
            if not o.is_empty and o.geom_type == "Polygon" and o.area > 0.8 * g.area: g = o
            elif o.geom_type == "MultiPolygon": g = max(o.geoms, key=lambda q: q.area)
            if g.area < 0.6 * g.envelope.area and len(g.exterior.coords) > 9: g = g.envelope   # anel em volta de outras peças (viga de junta PM-112): fica o contorno externo
            res_b.append((t, g))
        for t, g in res_b:
            g = g.simplify(5)
            out.append({"seg": seg, "fase": fase, "tipo": t, "utm": [tuple(np.array([x, y, 1]) @ M) for x, y in list(g.exterior.coords)[:-1]]})
        print(f"  {rotulo} vista {k + 1}: {len(res_b)} de {len(vista)} peças com contorno ({len(res_b) - len(res)} pelo bloco do Revit); amarrada em {n} estacas, erro máx. {erro:.2f} m")
    return out


def cais_existente(loc, laje):
    src = open(FUNDO, encoding="utf-8").read()
    E0, N0 = (float(re.search(k + r":\s*([\d.]+)", src)[1]) for k in ("E0", "N0"))
    ls, cur = [], None
    for c, x, y in re.findall(r"([Ml])\s*(-?[\d.]+)[ ,]?(-?[\d.]+)", re.search(r'd:\s*"([^"]+)"', src)[1]):
        x, y = float(x), float(y)
        if c == "M": cur = (x, y); continue
        n = (cur[0] + x, cur[1] + y)
        if n != cur: ls.append(LineString([loc(E0 + cur[0], N0 + cur[1]), loc(E0 + n[0], N0 + n[1])]))
        cur = n
    faces = list(polygonize(unary_union(ls)))
    ligadas = unary_union([g.buffer(0.03) for g in faces]).buffer(-0.03)
    # ponto no meio do cais existente, à frente do 01B (v negativo = lado do mar no sistema da planta)
    cais = next((g for g in getattr(ligadas, "geoms", [ligadas]) if g.contains(Point(100, -20))), None)
    if cais is None: print("  cais existente não encontrado no fundo"); return []
    sel = [g for g in faces if cais.contains(g.representative_point()) and not laje.contains(g.representative_point())
           and g.centroid.y < 8 and g.area > 0.5]
    x = unary_union([g.buffer(0.03) for g in sel]).buffer(-0.03)
    # o fundo é do projeto básico: a borda da laje nele fica até 0,6 m antes das peças do executivo, que encostam
    # no cais existente ("ESTRUTURA EXISTENTE" colada na borda dos arranjos); estica o cais até as peças
    x = x.union(x.buffer(0.8, join_style=2).intersection(cais)).difference(laje)
    x = [g.simplify(0.05) for g in getattr(x, "geoms", [x]) if g.area > 20]
    print(f"  cais existente: {len(x)} área(s), {sum(g.area for g in x):.0f} m²")
    return [[[round(a, 2), round(b, 2)] for a, b in list(g.exterior.coords)[:-1]] for g in x]


ERROS = {}   # erro máximo do amarre por segmento (m)
EIXOS_DESENHO = []   # [seg, eixo, [2 pontos UTM]]


def main():
    if not ODA: sys.exit("ODA File Converter não encontrado")
    EST = estacas()
    dwgs = {n: dwg_de(n) for n in ARRANJOS}
    tmp = tempfile.mkdtemp(prefix="pm_planta_")
    try:
        sem_exe_03 = not any(dwgs[n] for n, (sg, _) in ARRANJOS.items() if sg == "03")
        bsc = {n: dwg_basico(n) for n in BASICO_03} if sem_exe_03 else {}
        dxfs = converter([f for f in [*dwgs.values(), *bsc.values()] if f], tmp)
        todas = []
        if bsc: todas += pecas_basico_03([(dxfs[os.path.splitext(os.path.basename(f))[0].upper()], BASICO_03[n]) for n, f in bsc.items() if f], EST)
        for n, f in dwgs.items():
            if not f: continue
            nome = os.path.splitext(os.path.basename(f))[0].upper()
            if nome not in dxfs: sys.exit(f"Conversão falhou: {nome}")
            todas += pecas_do_desenho(dxfs[nome], *ARRANJOS[n], EST, nome.replace("WS-F3-CON-ENG-GEN-CIV-", ""))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    # ajuste fino onde as estacas saem dos cruzamentos dos eixos (01A, 02): leva os capitéis para cima das estacas.
    # Todas as vistas do segmento foram amarradas nas mesmas estacas, então a mesma correção (UTM -> UTM) vale para todas.
    for seg, erro in ERROS.items():
        if erro < 0.05: continue
        E = np.array([(float(r[5]), float(r[6])) for r in EST if r[0] == seg and r[2] == "METALICA" and r[5]])
        cap = [np.mean(p["utm"], axis=0) for p in todas if p["seg"] == seg and re.fullmatch(r"PM-0\d", p["tipo"])]
        C, erro_c = np.vstack([np.eye(2), [0, 0]]), erro
        for raio in (4.0, 2.0, 1.0, 0.5):        # casa cada capitel com a estaca mais próxima, apertando o raio a cada volta
            A, B = [], []
            for c in cap:
                q = np.append(c, 1) @ C; d = np.hypot(*(E - q).T); k = int(d.argmin())
                if d[k] < raio: A.append(np.append(c, 1)); B.append(E[k])
            if len(A) < 6: break
            A, B = np.array(A), np.array(B); C, *_ = np.linalg.lstsq(A, B, rcond=None)
            erro_c = float(np.hypot(*(A @ C - B).T).max())
        if erro_c < erro:
            print(f"  segmento {seg}: ajuste fino pelos capitéis sobre as estacas, erro máx. {erro:.2f} -> {erro_c:.2f} m")
            for p in todas:
                if p["seg"] == seg: p["utm"] = [tuple(np.append(q, 1) @ C) for q in p["utm"]]
            for e in EIXOS_DESENHO:
                if e[0] == seg: e[2] = [tuple(np.append(q, 1) @ C) for q in e[2]]
            ERROS[seg] = erro_c

    # sistema da planta: ângulo do cais pelas estacas metálicas de um mesmo eixo; origem no canto mínimo
    met = [(float(r[5]), float(r[6])) for r in EST if r[2] == "METALICA" and r[5]]
    por_eixo = collections.defaultdict(list)
    for r in EST:
        m = re.match(r"^(\d+)-([A-Z])$", r[1])
        if m and r[2] == "METALICA": por_eixo[(r[0], m[1])].append((float(r[5]), float(r[6])))
    ang = []
    for l in por_eixo.values():
        if len(l) < 3: continue
        a = np.array(l) - np.mean(l, axis=0); u, s, vt = np.linalg.svd(a); d = vt[0]
        ang.append(math.atan2(d[1], d[0]) % math.pi)
    th = float(np.median(ang)) - math.pi / 2          # eixos numerados atravessam o cais: o cais corre a 90° (01A à esquerda, como na planta das estacas)
    c, s = math.cos(th), math.sin(th)
    E0, N0 = min(p[0] for p in met), min(p[1] for p in met)
    loc = lambda E, N: (round((E - E0) * c + (N - N0) * s, 2), round(-((E - E0) * -s + (N - N0) * c), 2))

    # peça repetida no desenho (duas instâncias do Revit no mesmo lugar, com dois rótulos): fica uma
    vistos, unicas = [], []
    for p in todas:
        g = Polygon(p["utm"]).buffer(0)
        if any(q["seg"] == p["seg"] and q["tipo"] == p["tipo"] and g.intersection(h).area > 0.9 * g.area for q, h in vistos):
            print(f"  {p['seg']} {p['tipo']}: peça repetida no mesmo lugar do desenho; contada uma vez"); continue
        vistos.append((p, g)); unicas.append(p)
    todas = unicas

    # ids: segmento-tipo-nn, numerados ao longo do cais e depois através
    grupos = collections.defaultdict(list)
    for p in todas:
        p["pts"] = [loc(*q) for q in p.pop("utm")]
        p["cx"] = sum(q[0] for q in p["pts"]) / len(p["pts"]); p["cy"] = sum(q[1] for q in p["pts"]) / len(p["pts"])
        grupos[(p["seg"], p["tipo"])].append(p)
    # peças do básico (03) não entram nas do executivo vizinho (a junta do básico não é a do executivo) e ficam na
    # mesma faixa do 02 através do cais: as pestanas do básico passam da borda do executivo
    exe = unary_union([Polygon(p["pts"]).buffer(0) for p in todas if not p.get("basico")])
    u02 = max((q[0] for p in todas if p["seg"] == "02" for q in p["pts"]), default=0)
    v02 = [q[1] for p in todas if p["seg"] == "02" and min(q[0] for q in p["pts"]) > u02 - 12 for q in p["pts"]]   # borda do 02 junto à junta com o 03
    faixa = Polygon([(-1e4, min(v02)), (1e4, min(v02)), (1e4, max(v02)), (-1e4, max(v02))]) if v02 else None
    for p in todas:
        if not p.get("basico"): continue
        g = Polygon(p["pts"]).buffer(0); r = g.difference(exe)
        if faixa is not None: r = r.intersection(faixa)
        if r.area < g.area * 0.999:
            r = max(getattr(r, "geoms", [r]), key=lambda q: q.area) if not r.is_empty else r
            p["pts"] = [] if r.is_empty or r.area < 0.3 * g.area else [(round(x, 2), round(y, 2)) for x, y in r.exterior.coords[:-1]]
    for l in grupos.values(): l[:] = [p for p in l if p["pts"]]
    pecas = []
    for (seg, tipo), l in sorted(grupos.items()):
        for k, p in enumerate(sorted(l, key=lambda p: (round(p["cx"]), p["cy"])), 1):
            pecas.append({"id": f"{seg}-{tipo.replace(' ', '')}-{k:03d}", "seg": seg, "fase": p["fase"], "tipo": tipo, "pts": p["pts"],
                          **({"familia": p["familia"], "basico": True} if p.get("basico") else {})})

    # concreto in loco (juntas, pontas de viga, bordas): o contorno da laje fechando os vãos de até 2,4 m
    # entre as peças; vai por baixo das peças, que ficam por cima
    uni = unary_union([Polygon(p["pts"]).buffer(0) for p in pecas])
    moldado = uni.buffer(1.2, join_style=2, mitre_limit=3).buffer(-1.2, join_style=2, mitre_limit=3)
    moldado = [Polygon(g.exterior).simplify(0.05) for g in getattr(moldado, "geoms", [moldado]) if g.area > 5]
    # cada pedaço de moldado vai para o segmento da peça mais perto (crescendo todos juntos, 20 cm por volta):
    # o filtro por segmento não mostra o do vizinho e a junta 01B/04 fica com quem está encostado nela
    livre = unary_union(moldado)
    corpo = {sg: unary_union([Polygon(p["pts"]).buffer(0) for p in pecas if p["seg"] == sg]) for sg in sorted({p["seg"] for p in pecas})}
    zona = {sg: Polygon() for sg in corpo}
    for d in [0.2 * i for i in range(1, 16)]:
        if livre.is_empty: break
        ganho = {sg: livre.intersection(g.buffer(d, join_style=2)) for sg, g in corpo.items()}
        for sg, g in ganho.items():
            g = g.difference(unary_union([ganho[o] for o in ganho if o < sg]))   # empate: fica com o primeiro
            zona[sg] = zona[sg].union(g)
        livre = livre.difference(unary_union(list(ganho.values())))
    # segmento só no básico (03): o básico não fecha a borda como o executivo; a laje dele vai até a borda do 02
    # (mesma faixa através do cais), e o que não é peça fica como moldado
    bas = [p for p in pecas if p.get("basico")]
    if bas and v02:
        u = [q[0] for p in bas for q in p["pts"]]
        caixa = Polygon([(min(u), min(v02)), (max(u), min(v02)), (max(u), max(v02)), (min(u), max(v02))])
        zona["03"] = zona.get("03", Polygon()).union(caixa.difference(unary_union([g for sg, g in corpo.items() if sg != "03"])))
    contorno = []
    for sg, g in zona.items():
        for q in getattr(g, "geoms", [g]):
            if q.geom_type == "Polygon" and q.area > 0.5:
                contorno.append({"seg": sg, "pts": [[round(x, 2), round(y, 2)] for x, y in list(q.simplify(0.05).exterior.coords)[:-1]]})

    # cais existente preenchido: no fundo (js/dados/fundo.js) ele é só linha e, vazio, parece um vão entre ele e a laje.
    # As faces fechadas pelas linhas do fundo ligadas ao cais (as que contêm um ponto no meio dele), fora da laje
    existente = cais_existente(loc, unary_union([uni] + moldado))

    # conferência com a tabela do arranjo
    tabela = json.loads(open(PECAS, encoding="utf-8").read().split("window.PECAS = ", 1)[1].rstrip().rstrip(";"))
    esperado = collections.Counter()
    for q in tabela["quantidades"]: esperado[(q["seg"], q["tipo"])] += q["qtd"]
    achado = collections.Counter((p["seg"], p["tipo"]) for p in pecas if not p.get("basico"))
    dif = {f"{k[0]} {k[1]}": (achado[k], esperado[k]) for k in set(esperado) | set(achado) if achado[k] != esperado[k]}
    print(f"{len(pecas)} peças desenhadas de {sum(esperado.values())} na tabela; diferenças (desenhadas, tabela): {dif or 'nenhuma'}")

    # estacas ao fundo (só posição e tipo; o status vem das estacas na fase de montagem)
    est = [[r[0], r[1], r[2][0], *loc(float(r[5]), float(r[6]))] for r in EST if r[5]]
    # malha: uma linha por eixo numerado e por linha com letra, passando pelas estacas que levam o nome (12-C, 0-C1...)
    nums, lets = collections.defaultdict(list), collections.defaultdict(list)
    for e in est:
        m = re.match(r"^(-?\d+)-([A-Z])(\d?)$", e[1])
        if not m: continue
        lets[m[2]].append(e[3:5])
        if not m[3]: nums[m[1]].append(e[3:5])        # 0-C1, 1-E2 (01A) saem do cruzamento: não marcam o eixo
    vmin, vmax = min(e[4] for e in est) - 4, max(e[4] for e in est) + 3
    umin, umax = min(e[3] for e in est) - 4, max(e[3] for e in est) + 3     # malha inteira, como na prancha
    eixos = []
    pos = collections.defaultdict(list)               # posição dos eixos numerados pelas linhas de eixo dos desenhos
    for seg, nome, q in EIXOS_DESENHO: pos[nome] += [loc(*p)[0] for p in q]
    for nome in pos: nums.setdefault(nome, [])
    for nome, pts in nums.items():                    # eixos numerados: retos, atravessando o cais
        a = np.array(pts) if pts else np.zeros((0, 2))
        u = round(float(np.median(pos[nome] if pos[nome] else a[:, 0])), 2)
        eixos.append(["n", nome, u, round(vmin, 2), u, round(vmax, 2)])
    for nome, pts in lets.items():
        a = np.array(pts); v = float(np.median(a[:, 1]))
        eixos.append(["l", nome, round(umin, 2), round(v, 2), round(umax, 2), round(v, 2)])
    # situação de cada desenho de arranjo (cores "por projeto" na planta)
    ctrl = situacao_controle(); projetos = []
    for n, (sg, fase) in ARRANJOS.items():
        c = ctrl.get(n, {"situacao": "PENDENTE"})
        rev = os.path.splitext(os.path.basename(dwgs[n]))[0].rsplit("-", 1)[1] if dwgs[n] else ""
        if rev and c.get("rev") and c["rev"] != rev: print(f"  DWG-{n}: na pasta rev. {rev}, no controle rev. {c['rev']}")
        projetos.append({"seg": sg, "fase": fase, "dwg": f"DWG-{n}", "rev": rev, **{k: v for k, v in c.items() if k != "rev"},
                         **({} if dwgs[n] else {"situacao": "PENDENTE"})})
    for n, f in bsc.items():
        if f: projetos.append({"seg": "03", "fase": BASICO_03[n], "dwg": "BSC-" + n, "rev": os.path.splitext(f)[0].rsplit("-", 1)[1], "situacao": "BÁSICO"})
    apoios(pecas, est)
    dados = {"origem": [E0, N0], "ang": th, "estacas": est, "eixos": eixos, "moldado": contorno, "existente": existente, "pecas": pecas, "projetos": projetos, "liberacao": liberacao(ctrl, projetos, pecas), "diferencas": dif, "erro_amarre": {k: round(v, 2) for k, v in ERROS.items()}}
    with open(SAIDA, "w", encoding="utf-8") as fh:
        fh.write("/* Gerado por ferramentas/gerar_planta.py a partir dos DWGs de arranjo. Não edite à mão.\n"
                 "   pts em metros no sistema da planta: u = (E-E0)cos(ang) + (N-N0)sin(ang); v = (E-E0)sin(ang) - (N-N0)cos(ang)  (o mesmo sistema da planta das estacas) */\n")
        fh.write("window.PLANTA = " + json.dumps(dados, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print("gravado", os.path.relpath(SAIDA), os.path.getsize(SAIDA) // 1024, "KB")


if __name__ == "__main__":
    main()
