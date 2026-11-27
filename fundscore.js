const Fs = (() => {
  const DAY = 86400000, dd = (a, b) => (Date.parse(b) - Date.parse(a)) / DAY, last = a => a && a.length ? a[a.length - 1] : null;
  const nf = (x, p) => x.toLocaleString("de-DE", { minimumFractionDigits: p, maximumFractionDigits: p });
  const fd = d => d.split("-").reverse().join(".");
  const usd = v => Math.abs(v) >= 1e9 ? nf(v / 1e9, 2) + " Mrd" : Math.abs(v) >= 1e6 ? nf(v / 1e6, 1) + " Mio" : nf(v, 0);
  // Stückweise lineare Bewertung von -1 (sehr schwach) bis +1 (sehr stark) über Stützpunkte [[x, y], ...] mit aufsteigendem x
  function lin(x, p) {
    if (x <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) if (x <= p[i][0]) return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
    return p[p.length - 1][1];
  }
  const GROUPS = { growth: ["Wachstum", 25], profit: ["Profitabilität", 25], stability: ["Finanzielle Stabilität", 20], value: ["Bewertung", 20], efficiency: ["Effizienz", 10] };
  const TAX = 0.21; // angenommener Steuersatz für die ROIC-Näherung

  // Reihen bereinigen: veraltete Quartalsdaten (z. B. alter Tag, der nicht mehr gemeldet wird) werden nicht verwendet
  function prepare(d) {
    const s = {}, notes = [], ends = [];
    for (const v of Object.values(d.series)) for (const e of v.annual) ends.push(e.end);
    const refEnd = ends.sort().pop() || null;
    for (const [k, v] of Object.entries(d.series)) {
      const c = { ...v, annual: v.annual.slice(), quarterly: v.quarterly.slice() }, lq = last(c.quarterly);
      if (refEnd && lq && dd(lq.end, refEnd) > 120) { notes.push("Quartalsdaten zu „" + k + "“ enden am " + fd(lq.end) + " und sind veraltet, sie werden nicht verwendet."); c.quarterly = []; }
      s[k] = c;
    }
    return { s, notes, refEnd };
  }

  function analyze(d, price, today) {
    if (!d || !d.available) return { rated: false, reason: (d && d.reason) || "Keine Fundamentaldaten verfügbar." };
    const sic = d.sic ? +d.sic : null;
    if (sic != null && sic >= 6000 && sic <= 6799) return { rated: false, reason: "Banken, Versicherungen, Finanz- und Immobiliengesellschaften (Branchencode " + d.sic + ", " + d.sicDescription + ") werden nicht bewertet: Verschuldung, Cashflow und Bilanz sind dort anders aufgebaut, die Kennzahlen wären irreführend." };
    const { s, notes, refEnd } = prepare(d), rows = [];
    if (!refEnd) return { rated: false, reason: "Keine Geschäftsjahresdaten verfügbar." };
    const now = today || new Date().toISOString().slice(0, 10);
    if (dd(refEnd, now) > 600) notes.push("Das letzte Geschäftsjahr endete am " + fd(refEnd) + ", die Daten sind sehr alt.");
    const A = (k, end) => s[k] && s[k].annual.find(e => e.end === end) || null;
    const fy = A("revenue", refEnd) ? refEnd : (s.revenue && last(s.revenue.annual) ? last(s.revenue.annual).end : refEnd);
    const per = (e, tag) => (tag || "GJ") + " bis " + fd(e.end), filedOf = (...es) => es.filter(Boolean).map(e => e.filed).sort().pop();
    const add = (id, g, w, label, value, text, rating, es, extra) => rows.push({ id, group: g, weight: w, label, value, text, rating, period: es && es.length ? per(es[0], extra && extra.tag) : null, filed: es && es.length ? filedOf(...es) : null, note: extra && extra.note || null });
    const na = (id, g, w, label, why) => rows.push({ id, group: g, weight: w, label, value: null, text: "nicht verfügbar", rating: null, period: null, filed: null, note: why });
    const rev = A("revenue", fy), ni = A("netIncome", fy), op = A("operatingIncome", fy), gp = A("grossProfit", fy), eps = A("epsDiluted", fy), da = A("depreciation", fy), ocf = A("operatingCashFlow", fy), cap = A("capex", fy);
    const ann = k => s[k] ? s[k].annual : [];

    // Wachstum
    const ra = ann("revenue").filter(e => e.end <= fy);
    if (ra.length >= 2 && ra[ra.length - 2].val > 0) { const g = (ra[ra.length - 1].val / ra[ra.length - 2].val - 1) * 100;
      add("revG", "growth", 7, "Umsatzwachstum (Jahr)", g, (g >= 0 ? "+" : "") + nf(g, 1) + " %", lin(g, [[-10, -1], [0, -0.5], [3, -0.1], [8, 0.3], [15, 0.7], [25, 1]]), [ra[ra.length - 1]]);
    } else na("revG", "growth", 7, "Umsatzwachstum (Jahr)", "weniger als 2 Geschäftsjahre");
    if (ra.length >= 4 && ra[ra.length - 4].val > 0) { const g = (Math.pow(ra[ra.length - 1].val / ra[ra.length - 4].val, 1 / 3) - 1) * 100;
      add("revCagr", "growth", 6, "Umsatzwachstum (3 Jahre p. a.)", g, (g >= 0 ? "+" : "") + nf(g, 1) + " % p. a.", lin(g, [[-10, -1], [0, -0.5], [3, -0.1], [8, 0.3], [15, 0.7], [25, 1]]), [ra[ra.length - 1]]);
    } else na("revCagr", "growth", 6, "Umsatzwachstum (3 Jahre p. a.)", "weniger als 4 Geschäftsjahre");
    const rq = s.revenue ? s.revenue.quarterly : [], lq = last(rq), pq = rq.length >= 5 ? rq[rq.length - 5] : null;
    if (lq && pq && pq.val > 0 && Math.abs(dd(pq.end, lq.end) - 365) <= 20) { const g = (lq.val / pq.val - 1) * 100;
      add("revQ", "growth", 5, "Umsatz letztes Quartal gegenüber Vorjahresquartal", g, (g >= 0 ? "+" : "") + nf(g, 1) + " %", lin(g, [[-10, -1], [0, -0.5], [3, -0.1], [8, 0.3], [15, 0.7], [25, 1]]), [lq], { tag: "Quartal", note: lq.derived ? "Quartal aus Jahr minus 3 Quartale berechnet" : null });
    } else na("revQ", "growth", 5, "Umsatz letztes Quartal gegenüber Vorjahresquartal", "keine vergleichbaren Quartalsdaten");
    const ea = ann("epsDiluted").filter(e => e.end <= fy);
    if (ea.length >= 2) { const a = ea[ea.length - 1].val, b = ea[ea.length - 2].val;
      if (a <= 0) add("epsG", "growth", 7, "Gewinn je Aktie (Jahr)", null, "Verlust (" + nf(a, 2) + ")", -1, [ea[ea.length - 1]]);
      else if (b <= 0) na("epsG", "growth", 7, "Gewinn je Aktie (Jahr)", "Vorjahr war ein Verlust, Wachstum nicht berechenbar");
      else { const g = (a / b - 1) * 100; add("epsG", "growth", 7, "Gewinn je Aktie (Jahr)", g, (g >= 0 ? "+" : "") + nf(g, 1) + " %", lin(g, [[-20, -1], [0, -0.4], [5, 0], [12, 0.4], [20, 0.8], [30, 1]]), [ea[ea.length - 1]]); }
    } else na("epsG", "growth", 7, "Gewinn je Aktie (Jahr)", "weniger als 2 Geschäftsjahre");

    // Profitabilität
    const mg = (id, w, label, num, pts) => { if (num && rev && rev.val > 0) { const m = num.val / rev.val * 100; add(id, "profit", w, label, m, nf(m, 1) + " %", lin(m, pts), [num]); } else na(id, "profit", w, label, "Zahlen fehlen"); };
    mg("netMargin", 8, "Nettogewinnmarge", ni, [[-5, -1], [0, -0.6], [5, 0], [10, 0.4], [20, 0.8], [30, 1]]);
    mg("opMargin", 9, "Operative Marge", op, [[-5, -1], [0, -0.5], [8, 0], [15, 0.5], [25, 1]]);
    mg("grossMargin", 4, "Bruttomarge", gp, [[10, -0.6], [25, -0.1], [40, 0.4], [60, 0.8], [80, 1]]);
    const fcf = ocf && cap ? ocf.val - cap.val : null;
    if (fcf != null && rev && rev.val > 0) { const m = fcf / rev.val * 100; add("fcfMargin", "profit", 4, "Free-Cashflow-Marge", m, nf(m, 1) + " % (FCF " + usd(fcf) + ")", lin(m, [[-5, -1], [0, -0.4], [5, 0.2], [10, 0.6], [20, 1]]), [ocf, cap]); } else na("fcfMargin", "profit", 4, "Free-Cashflow-Marge", "Cashflow oder Investitionen fehlen");

    // Finanzielle Stabilität: neueste Bilanz mit Vermögen und Eigenkapital zum selben Datum
    const inst = k => s[k] ? s[k].quarterly.concat(s[k].annual) : [];
    const common = (...ks) => { const sets = ks.map(k => new Map(inst(k).map(e => [e.end, e]))); const ends = [...sets[0].keys()].filter(e => sets.every(m => m.has(e))).sort(); const e = last(ends); return e ? sets.map(m => m.get(e)) : null; };
    const ae = common("assets", "equity");
    if (ae && ae[0].val > 0) { const r = ae[1].val / ae[0].val * 100; add("equityRatio", "stability", 5, "Eigenkapitalquote", r, nf(r, 1) + " %", lin(r, [[0, -1], [5, -0.7], [15, -0.2], [30, 0.4], [50, 1]]), ae, { tag: "Stichtag" }); } else na("equityRatio", "stability", 5, "Eigenkapitalquote", "Bilanzdaten fehlen");
    const debtAt = end => { const a = inst("debtLong").find(e => e.end === end), b = inst("debtCurrent").find(e => e.end === end); return a || b ? { val: (a ? a.val : 0) + (b ? b.val : 0), es: [a, b].filter(Boolean) } : null; };
    const ce = common("cash"), cashE = ce ? ce[0] : null;
    const debtNow = cashE ? debtAt(cashE.end) : null;
    if (debtNow && ae && ae[0].val > 0) { const nc = cashE.val - debtNow.val, p = nc / ae[0].val * 100; add("netCash", "stability", 4, "Netto-Cash (Cash minus Schulden)", p, usd(nc) + " (" + nf(p, 1) + " % der Bilanzsumme)", lin(p, [[-30, -1], [-10, -0.4], [0, 0], [10, 0.5], [25, 1]]), [cashE, ...debtNow.es], { tag: "Stichtag", note: "Schulden aus den gemeldeten Posten langfristig und kurzfristig, Näherung" }); } else na("netCash", "stability", 4, "Netto-Cash (Cash minus Schulden)", "Schulden- oder Cashposten nicht gemeldet");
    const dFY = A("debtLong", fy) || A("debtCurrent", fy) ? debtAt(fy) : null, ebitda = op && da ? op.val + da.val : null;
    if (dFY && ebitda != null) { if (ebitda <= 0) add("debtEbitda", "stability", 7, "Schulden im Verhältnis zum EBITDA", null, "EBITDA negativ oder null", -1, [op, da], { note: "EBITDA = operatives Ergebnis + Abschreibungen, Näherung" });
      else { const r = dFY.val / ebitda; add("debtEbitda", "stability", 7, "Schulden im Verhältnis zum EBITDA", r, nf(r, 1) + "×", lin(r, [[0.5, 1], [1.5, 0.6], [3, 0], [4.5, -0.6], [6, -1]]), [op, da, ...dFY.es], { note: "EBITDA = operatives Ergebnis + Abschreibungen, Näherung" }); }
    } else na("debtEbitda", "stability", 7, "Schulden im Verhältnis zum EBITDA", "Schulden oder Abschreibungen nicht gemeldet");
    const oa = ann("operatingCashFlow"), pa = ann("capex"), fcfs = oa.map(o => { const c = pa.find(x => x.end === o.end); return c ? { end: o.end, val: o.val - c.val, e: [o, c] } : null; }).filter(Boolean).slice(-5);
    if (fcfs.length >= 3) { const pos = fcfs.filter(x => x.val > 0).length; add("fcfTrend", "stability", 4, "Free Cashflow über mehrere Jahre", pos, pos + " von " + fcfs.length + " Jahren positiv", lin(pos / fcfs.length * 100, [[0, -1], [40, -0.5], [60, 0.2], [80, 0.7], [100, 1]]), fcfs[fcfs.length - 1].e); } else na("fcfTrend", "stability", 4, "Free Cashflow über mehrere Jahre", "weniger als 3 Jahre vergleichbar");

    // Bewertung (Kurs von der Kursseite der App)
    const sh = last(inst("shares").sort((a, b) => a.end < b.end ? -1 : 1));
    const implied = ni && eps && eps.val > 0 ? ni.val / eps.val : null;
    const sharesOk = !!(sh && implied && sh.val / implied > 0.7 && sh.val / implied < 1.3);
    const mcap = price > 0 && sharesOk ? price * sh.val : null;
    if (!(price > 0)) { for (const [id, w, l] of [["pe", 8, "KGV"], ["ps", 4, "KUV"], ["pb", 3, "KBV"], ["evEbitda", 5, "EV/EBITDA"]]) na(id, "value", w, l, "kein aktueller Kurs"); }
    else {
      if (eps) { if (eps.val <= 0) add("pe", "value", 8, "KGV", null, "kein KGV, Verlust je Aktie", -1, [eps], { note: "Basis: Gewinn je Aktie des letzten Geschäftsjahres" });
        else { const pe = price / eps.val; add("pe", "value", 8, "KGV", pe, nf(pe, 1), lin(pe, [[8, 1], [15, 0.5], [22, 0], [30, -0.4], [45, -0.8], [60, -1]]), [eps], { note: "Kurs geteilt durch Gewinn je Aktie des letzten Geschäftsjahres, ohne Branchenvergleich" }); }
      } else na("pe", "value", 8, "KGV", "Gewinn je Aktie fehlt");
      const noShares = sh ? "Aktienzahl passt nicht zum Gewinn je Aktie (z. B. mehrere Aktiengattungen), daher unsicher" : "Aktienzahl nicht gemeldet";
      if (mcap && rev && rev.val > 0) { const v = mcap / rev.val; add("ps", "value", 4, "KUV", v, nf(v, 1), lin(v, [[1, 1], [3, 0.3], [6, -0.3], [10, -0.8], [15, -1]]), [rev, sh], { note: "Marktkapitalisierung " + usd(mcap) + " (Kurs mal Aktienzahl vom " + fd(sh.end) + ")" }); } else na("ps", "value", 4, "KUV", mcap === null ? noShares : "Umsatz fehlt");
      if (mcap && ae && ae[1].val > 0) { const v = mcap / ae[1].val; add("pb", "value", 3, "KBV", v, nf(v, 1), lin(v, [[1, 1], [3, 0.2], [6, -0.4], [10, -0.8], [15, -1]]), [ae[1], sh], { tag: "Stichtag" }); } else na("pb", "value", 3, "KBV", mcap === null ? noShares : "Eigenkapital fehlt oder negativ");
      if (mcap && ebitda > 0 && debtNow) { const ev = mcap + debtNow.val - cashE.val, v = ev / ebitda; add("evEbitda", "value", 5, "EV/EBITDA", v, nf(v, 1), lin(v, [[7, 1], [12, 0.4], [18, -0.2], [25, -0.7], [35, -1]]), [op, da, sh], { note: "Unternehmenswert " + usd(ev) + " (Marktkapitalisierung + Schulden − Cash), Näherung" }); } else na("evEbitda", "value", 5, "EV/EBITDA", mcap === null ? noShares : "EBITDA, Schulden oder Cash fehlen");
    }
    // Effizienz
    const eqFY = A("equity", fy);
    if (ni && eqFY && eqFY.val > 0) { const r = ni.val / eqFY.val * 100; add("roe", "efficiency", 5, "Eigenkapitalrendite (ROE)", r, nf(r, 1) + " %", lin(r, [[0, -1], [8, 0], [15, 0.5], [25, 1]]), [ni, eqFY]); } else na("roe", "efficiency", 5, "Eigenkapitalrendite (ROE)", "Nettogewinn oder Eigenkapital fehlt");
    const cashFY = A("cash", fy);
    if (op && eqFY && dFY && cashFY) { const ic = dFY.val + eqFY.val - cashFY.val; if (ic > 0) { const r = op.val * (1 - TAX) / ic * 100; add("roic", "efficiency", 5, "Kapitalrendite (ROIC, Näherung)", r, nf(r, 1) + " %", lin(r, [[0, -0.6], [6, 0], [12, 0.5], [20, 1]]), [op, eqFY, ...dFY.es, cashFY], { note: "NOPAT = operatives Ergebnis × (1 − 21 % Steuersatz angenommen); investiertes Kapital = Schulden + Eigenkapital − Cash" }); } else na("roic", "efficiency", 5, "Kapitalrendite (ROIC, Näherung)", "investiertes Kapital null oder negativ"); } else na("roic", "efficiency", 5, "Kapitalrendite (ROIC, Näherung)", "Schulden, Eigenkapital oder Cash fehlen");
    na("peg", "value", 0, "PEG", "benötigt Gewinnprognosen von Analysten, kostenlos nicht verfügbar");

    // Auswertung: fehlende Kennzahlen zählen weder positiv noch negativ
    const scored = rows.filter(r => r.rating != null && r.weight > 0), wAll = rows.filter(r => r.weight > 0).reduce((a, r) => a + r.weight, 0), wSum = scored.reduce((a, r) => a + r.weight, 0);
    const groups = {};
    for (const [g, [name, w]] of Object.entries(GROUPS)) {
      const rs = rows.filter(r => r.group === g && r.weight > 0), sc = rs.filter(r => r.rating != null), ws = sc.reduce((a, r) => a + r.weight, 0);
      groups[g] = { name, weight: w, coverage: ws / rs.reduce((a, r) => a + r.weight, 0), score: ws ? Math.round(50 + 50 * sc.reduce((a, r) => a + r.weight * r.rating, 0) / ws) : null };
    }
    const coverage = wSum / wAll;
    const score = coverage >= 0.5 ? Math.round(50 + 50 * scored.reduce((a, r) => a + r.weight * r.rating, 0) / wSum) : null;
    const label = score == null ? "nicht ausreichend belegt" : score >= 80 ? "sehr stark" : score >= 60 ? "solide" : score >= 40 ? "durchschnittlich" : score >= 20 ? "schwach" : "sehr schwach";
    if (score == null) notes.push("Nur " + Math.round(coverage * 100) + " % der Gewichtung sind berechenbar (mindestens 50 % nötig), deshalb gibt es keinen Score.");
    else if (coverage < 1) notes.push(Math.round(coverage * 100) + " % der Gewichtung sind berechenbar, fehlende Kennzahlen wurden nicht mitgerechnet (weder positiv noch negativ).");
    notes.push("Die Maßstäbe gelten für alle Branchen gleich (kein Branchenvergleich). Hohe Bewertungskennzahlen sind bei Wachstumsbranchen häufiger und nicht automatisch ein Fehler.");
    return { rated: true, name: d.name, ticker: d.ticker, sic: d.sic, sicDescription: d.sicDescription, fiscalYearEnd: fy, asOf: d.asOf, price, score, label, coverage, groups, rows, notes, source: d.source };
  }
  return { analyze, prepare, lin, GROUPS };
})();
if (typeof module !== "undefined") module.exports = Fs;
