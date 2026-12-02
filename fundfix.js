(() => {
  // Feinschliff der Fundamentalanzeige: verständlichere Hinweise und ein Vorbehalt zum Cash
  const base = Fs.analyze;
  Fs.analyze = function (d, price, today) {
    const r = base(d, price, today);
    if (!r.rated) return r;
    // Hinweise zu veralteten Quartalsdaten nur für den Umsatz zeigen (nur er wird quartalsweise verwendet), mit deutschem Namen
    r.notes = r.notes.filter(n => !/^Quartalsdaten zu „/.test(n) || /^Quartalsdaten zu „revenue“/.test(n)).map(n => n.replace("„revenue“", "„Umsatz“"));
    const cav = "Cash sind nur Zahlungsmittel ohne kurzfristige Wertpapiere. Bei Firmen mit großen Wertpapierbeständen (z. B. Apple) wirkt der Netto-Cash dadurch zu niedrig";
    for (const x of r.rows) if ((x.id === "netCash" || x.id === "evEbitda") && x.rating != null) x.note = (x.note ? x.note + ". " : "") + cav;
    return r;
  };
})();
