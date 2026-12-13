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

// The layout of the real BAN (Bundeswehr Bekleidungsmanagement, "Persönliches Bekleidungskonto"), rebuilt with
// invented person data: columns ASD-Nr. | Bezeichnung (size repeated at the end) | Größe (cut to 8 characters) |
// Ausgabegrund | Ausgabe; a two-line header "Verluste / (Austragung)" on the right with handwritten-looking values,
// the person block repeated on every page, a barcode with a serial under a row, a last page with the declaration.
// rows: [{ no, name, size, qty (null = lost by OCR), loss }]
export function synthRealBan({ rows, perPage = 30, ocr = "ASO-Nr." } = {}) {
  const out = [];
  const pages = Math.ceil(rows.length / perPage) + 1;
  for (let p = 0; p < pages; p++) {
    const items = [];
    const put = (str, x, y, h = 9) => items.push({ str, x, y, w: str.length * 4.6, h });
    put("Persönliches Bekleidungskonto", 42, 793, 12); put("Bekleidungs- und Ausrüstungsnachweis", 42, 774, 12);
    put("Ausdruck am:", 447, 754); put("01.01.2024", 512, 754);
    put("PK:", 41, 735); put("010101X99999", 108, 735);
    put("Name:", 41, 722); put("MAX MUSTERMANN", 108, 722);
    put("Dienststelle:", 41, 710); put("12345678 Musterkaserne", 108, 710);
    put("Status:", 40, 698); put("99 Bitte nachpflegen", 108, 698);
    put("III II IIII I", 434, 704); put("010101X99999", 460, 691);
    const chunk = rows.slice(p * perPage, (p + 1) * perPage);
    if (chunk.length) {
      put("Verluste", 480, 667); put(ocr, 41, 661); put("Bezeichnung", 109, 661); put("Größe", 315, 661); put("Ausgabegrund", 356, 661); put("Ausgabe", 431, 661); put("(Austragung)", 480, 656);
      let y = 639;
      for (const r of chunk) {
        put(r.no, 38, y); put(r.name, 114, y); if (r.size) put(r.size.slice(0, 8), 313, y);
        if (r.qty != null) put(String(r.qty), 447, y);
        if (r.loss) put(r.loss, 480, y);
        y -= 16;
        if (r.barcode) { put("III III IIII IIIII III II", 105, y - 14, 12); put(r.barcode, 167, y - 24); y -= 40; }
      }
    } else {
      put("1.", 40, 629); put("Ich bestätige den Empfang bzw. die Änderung der oben eingetragenen Bekleidungs- und", 96, 629);
      put("Ausrüstungsgegenstände.", 95, 618); put("Datum", 330, 200); put("Unterschrift", 420, 200);
    }
    put(`Seite ${p + 1} von ${pages}`, 277, 48);
    put("Ausgabe durch die Servicestation der Bundeswehr Bekleidungsmanagement GmbH", 121, 31);
    out.push({ width: 595, height: 842, items });
  }
  return out;
}
