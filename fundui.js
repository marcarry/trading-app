(() => {
  const st = document.createElement("style");
  st.textContent = ".fbars{display:flex;align-items:flex-end;gap:6px;height:96px;margin:8px 0 2px}.fbar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;min-width:0}" +
    ".fbar i{display:block;width:100%;border-radius:3px 3px 0 0;background:#4aa3ff}.fbar i.neg{background:#ff3b30}.fbar span{font-size:10px;color:#888;margin-top:3px}.fbar b{font-size:10px;color:#ccc;font-weight:400;margin-bottom:2px}" +
    ".frow{padding:8px 0;border-bottom:1px solid #1c1c1c}.frow .top{display:flex;justify-content:space-between;gap:10px;font-size:14px}.frow .top b{text-align:right}.frow .sm{font-size:12px;color:#888;line-height:1.4;margin-top:2px}" +
    ".fgrp{display:flex;justify-content:space-between;font-size:13px;padding:3px 0}";
  document.head.append(st);

  const btn = el("button", "aibtn"), panel = el("div", "aipanel");
  panel.hidden = true;
  let open = false, infoOn = false, state = null;
  const cache = new Map();
  $("info").before(btn, panel);
  btn.onclick = () => { open = !open; if (open) start(); refresh(); };

  const GRAY = "#9a9a9a";
  const nf = (x, p) => x.toLocaleString("de-DE", { minimumFractionDigits: p, maximumFractionDigits: p });
  const fd = d => d.split("-").reverse().join(".");
  const scol = s => s == null ? GRAY : s >= 60 ? "#00c805" : s >= 40 ? "#ffd60a" : "#ff3b30";
  const rtag = r => r == null ? ["nicht verfügbar", "#777"] : r > 0.3 ? ["stark", "#00c805"] : r < -0.3 ? ["schwach", "#ff3b30"] : ["neutral", GRAY];
  const mrd = v => Math.abs(v) >= 1e9 ? nf(v / 1e9, 1) : Math.abs(v) >= 1e6 ? nf(v / 1e6, 0) + "M" : nf(v, 0);

  const eligible = () => !!S.asset && S.asset.source === "yahoo" && S.asset.type !== "ETF";
  function start() {
    if (!eligible()) return;
    const sym = S.asset.symbol;
    if (cache.has(sym)) { state = { sym, status: "done", data: cache.get(sym) }; return; }
    if (state && state.sym === sym && state.status === "loading") return;
    state = { sym, status: "loading" };
    Fund.load(sym).then(d => { cache.set(sym, d); if (state && state.sym === sym) { state = { sym, status: "done", data: d }; refresh(); } })
      .catch(e => { if (state && state.sym === sym) { state = { sym, status: "error", msg: e.message }; refresh(); } });
  }

  function infoBox(r) {
    const b = el("div", "aiinfobox"), row = (t, x) => { const d = el("div"); d.append(el("b", null, t), document.createTextNode(x)); d.style.marginTop = "6px"; return d; };
    b.append(
      row("Was der Score ist: ", "Eine Zahl von 0 bis 100 für die finanzielle Qualität des Unternehmens, berechnet aus geprüften Zahlen der offiziellen Geschäftsberichte (SEC). Sie ist keine Prognose und sagt nichts darüber, ob der Kurs gerade ein guter Einstieg ist."),
      row("So wird gerechnet: ", "Jede Kennzahl bekommt anhand fester Stufen eine Wertung von −1 (sehr schwach) bis +1 (sehr stark), zum Beispiel Umsatzwachstum ab 15 % pro Jahr als stark. Die Wertungen werden nach Gewicht gemittelt: Score = 50 + 50 × gewichteter Durchschnitt."),
      row("Gewichtung der Bereiche: ", Object.values(r.groups).map(g => g.name + " " + g.weight + " %").join(", ") + "."),
      row("Einordnung: ", "0–19 sehr schwach, 20–39 schwach, 40–59 durchschnittlich, 60–79 solide, 80–100 sehr stark."),
      row("Fehlende Zahlen: ", "Kennzahlen, die ein Unternehmen nicht meldet, zählen weder positiv noch negativ. Unter 50 % berechenbarer Gewichtung gibt es keinen Score."),
      row("Grenzen: ", "Alle Branchen werden mit denselben Stufen bewertet, es gibt keinen Branchenvergleich. EV/EBITDA und ROIC sind Näherungen, PEG ist nicht verfügbar. Banken und Versicherungen werden nicht bewertet. Keine Anlageberatung.")
    );
    return b;
  }

  function bars(series, title, d) {
    const a = series && series.annual ? series.annual.slice(-6) : [];
    if (a.length < 2) return null;
    const box = el("div"), mx = Math.max(...a.map(e => Math.abs(e.val))) || 1, wrap = el("div", "fbars");
    a.forEach(e => {
      const c = el("div", "fbar"), i = el("i", e.val < 0 ? "neg" : ""), v = el("b", null, mrd(e.val));
      i.style.height = Math.max(3, Math.abs(e.val) / mx * 64) + "px";
      c.append(v, i, el("span", null, e.end.slice(0, 4)));
      wrap.append(c);
    });
    box.append(el("div", "sub", title + " in Mrd USD (Geschäftsjahre, Stand " + fd(a[a.length - 1].end) + ")"), wrap);
    return box;
  }

  function refresh() {
    btn.textContent = "Fundamentalanalyse " + (open ? "▴" : "▾");
    panel.hidden = !open;
    if (!open) return;
    panel.replaceChildren();
    const add = n => panel.append(n);
    const head = t => add(el("div", "aih", t));
    const para = (t, cls) => add(el("div", cls || "aip", t));
    const list = items => { const ul = el("ul"); items.forEach(t => ul.append(el("li", null, t))); add(ul); };
    if (!S.asset) { para("Kein Wertpapier gewählt.", "sub"); return; }
    if (S.asset.source === "binance") { para("Für Kryptowährungen gibt es keine Aktien-Fundamentalanalyse. Eine eigene Bewertung mit passenden Kennzahlen (Marktkapitalisierung, Umlaufmenge, Tokenomics) ist für später vorgesehen.", "sub"); return; }
    if (!eligible()) { para("Für ETFs und Fonds gibt es keine Unternehmenskennzahlen, daher keine Fundamentalanalyse.", "sub"); return; }
    if (!state || state.status === "loading") { para("Lade Fundamentaldaten von der SEC … (beim ersten Mal ein paar Sekunden)", "sub"); return; }
    if (state.status === "error") {
      para("Die Fundamentaldaten konnten nicht geladen werden: " + state.msg, "err");
      const b = el("button", "chip", "Erneut versuchen"); b.onclick = () => { state = null; start(); refresh(); }; add(b); return;
    }
    const d = state.data, r = Fs.analyze(d, S.last, new Date().toISOString().slice(0, 10));
    if (!r.rated) { head("Keine Bewertung"); para(r.reason); para("Datenquelle: SEC EDGAR. Keine Anlageberatung.", "aidisc"); return; }

    // Score und Teilbereiche
    const grid = el("div", "aigrid"), a = el("div", "aicard"), ah = el("div", "aict");
    const ib = el("button", "aiinfo", "ⓘ"); ib.setAttribute("aria-label", "Erklärung anzeigen"); ib.onclick = () => { infoOn = !infoOn; refresh(); };
    ah.append(el("span", null, "Fundamental-Score"), ib);
    const c0 = scol(r.score), sc = el("div", "aiscore", r.score == null ? "–" : String(r.score)), sl = el("div", "aival", r.label);
    sc.style.color = c0; sl.style.color = c0;
    a.append(ah, sc, el("div", "sub", "von 100"), sl);
    if (r.score != null) { const g = el("div", "aigauge"), m = el("i"); m.style.left = r.score + "%"; g.append(m); a.append(g); }
    const b = el("div", "aicard");
    b.append(el("div", "aict", "Teilbereiche"));
    for (const g of Object.values(r.groups)) { const x = el("div", "fgrp"), v = el("b", null, g.score == null ? "–" : String(g.score)); v.style.color = scol(g.score); x.append(el("span", "sub", g.name + " (" + g.weight + " %)"), v); b.append(x); }
    grid.append(a, b); add(grid);
    if (infoOn) add(infoBox(r));

    head("Auf einen Blick");
    const kv = (k, v) => { const x = el("div", "aikv"); x.append(el("span", "sub", k), el("b", null, v)); add(x); };
    kv("Unternehmen", r.name + " (" + r.ticker + ")");
    kv("Branche", r.sic ? r.sic + " " + r.sicDescription : "unbekannt");
    kv("Letztes Geschäftsjahr bis", fd(r.fiscalYearEnd));
    kv("Daten zuletzt eingereicht", r.asOf ? fd(r.asOf) : "unbekannt");
    kv("Aktueller Kurs (Bewertung)", S.last ? nf(S.last, S.last < 10 ? 4 : 2) + (S.data && S.data.currency ? " " + S.data.currency : "") : "nicht verfügbar");

    head("Umsatz und Gewinn");
    const g1 = bars(d.series.revenue, "Umsatz", d), g2 = bars(d.series.netIncome, "Nettogewinn", d);
    if (g1) add(g1); if (g2) add(g2); if (!g1 && !g2) para("Zu wenige Geschäftsjahre für ein Diagramm.", "sub");

    const sc2 = r.rows.filter(x => x.rating != null && x.weight > 0);
    const pos = sc2.filter(x => x.rating >= 0.4).sort((p, q) => q.rating * q.weight - p.rating * p.weight).slice(0, 4);
    const neg = sc2.filter(x => x.rating <= -0.4).sort((p, q) => p.rating * p.weight - q.rating * q.weight).slice(0, 4);
    head("Positive Faktoren"); if (pos.length) list(pos.map(x => x.label + ": " + x.text)); else para("Keine Kennzahl ist deutlich stark.", "sub");
    head("Negative Faktoren"); if (neg.length) list(neg.map(x => x.label + ": " + x.text)); else para("Keine Kennzahl ist deutlich schwach.", "sub");

    head("Erklärung");
    const gs = Object.values(r.groups).filter(g => g.score != null);
    para(r.score == null ? "Für einen Gesamtscore sind zu wenige Kennzahlen berechenbar." : "Der Score von " + r.score + " ergibt sich aus " + sc2.length + " berechenbaren Kennzahlen (" + Math.round(r.coverage * 100) + " % der Gewichtung). Teilbereiche: " + gs.map(g => g.name + " " + g.score).join(", ") + ".");

    head("Kennzahlen im Detail");
    for (const [gid, grp] of Object.entries(r.groups)) {
      add(el("div", "sub", grp.name));
      r.rows.filter(x => x.group === gid).forEach(x => {
        const row = el("div", "frow"), top = el("div", "top"), t = rtag(x.rating), tag = el("b", null, x.text + "  ·  " + t[0]);
        tag.style.color = x.rating == null ? "#777" : t[1];
        top.append(el("span", null, x.label), tag);
        row.append(top);
        const meta = [x.period ? x.period + ", eingereicht " + fd(x.filed) : null, x.note].filter(Boolean).join(". ");
        if (meta) row.append(el("div", "sm", meta));
        add(row);
      });
    }

    head("Vergleich mit Wettbewerbern");
    para("Nicht verfügbar: Kostenlos gibt es dafür keine verlässlichen Vergleichsdaten.", "sub");
    head("Hinweise"); list(r.notes);
    para("Regelbasierte Auswertung der offiziellen Geschäftsberichte (Quelle: " + r.source + ", zuletzt eingereicht am " + (r.asOf ? fd(r.asOf) : "unbekannt") + "). Keine Prognose und keine Anlageberatung.", "aidisc");
  }

  const baseOpen = openChart;
  openChart = function (x) { baseOpen(x); open = false; infoOn = false; state = null; refresh(); };
  refresh();
})();
