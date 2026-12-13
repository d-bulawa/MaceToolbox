// Synthetic BAN pages for the parser tests (invented layout and values, no real document): text items with
// positions like pdf.js gives them (y up). The person block at the top must never reach the result.
export function synthBan({ header = ["Lfd. Nr.", "Versorgungsnummer", "Bezeichnung", "Größe", "Anzahl"], rows, pages = 1, repeatHeader = true, person = true } = {}) {
  const X = { "Lfd. Nr.": 40, Versorgungsnummer: 90, VersNr: 90, Bezeichnung: 210, Benennung: 210, Gegenstand: 210, "Größe": 400, Anzahl: 470, Menge: 470 };
  const out = [];
  const per = Math.ceil(rows.length / pages);
  for (let p = 0; p < pages; p++) {
    const items = [];
    const put = (str, x, y, h = 10) => items.push({ str, x, y, w: str.length * 5, h });
    let y = 800;
    if (p === 0) {
      put("Bekleidungs- und Ausrüstungsnachweis", 40, y, 14); y -= 30;
      if (person) {
        put("Name:", 40, y); put("Mustermann, Max", 100, y); y -= 14;
        put("Dienstgrad:", 40, y); put("Obergefreiter d.R.", 110, y); y -= 14;
        put("Personenkennziffer:", 40, y); put("010101-M-12345", 140, y); y -= 14;
        put("Anschrift:", 40, y); put("Musterweg 1, 12345 Musterstadt", 100, y); y -= 24;
      }
    }
    if (p === 0 || repeatHeader) { for (const h of header) put(h, X[h] ?? 40, y); y -= 16; }
    rows.slice(p * per, (p + 1) * per).forEach((r, i) => {
      put(String(p * per + i + 1), 40, y);
      if (r.nsn && header.some((h) => /vers/i.test(h))) put(r.nsn, 90, y);
      put(r.name, 210, y);
      if (r.wrap) { put(r.wrap, 210, y - 11); }
      if (r.size && header.includes("Größe")) put(r.size, 400, y);
      put(String(r.qty), 470, y);
      y -= r.wrap ? 27 : 16;
    });
    put(`Seite ${p + 1} von ${pages}`, 260, 40);
    if (p === pages - 1) { put("Unterschrift", 40, 80); put("Ort, Datum", 300, 80); }
    out.push({ width: 595, height: 842, items });
  }
  return out;
}
