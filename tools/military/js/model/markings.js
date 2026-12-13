// Classification markings (pure, unit tested). Every import first runs through detectMarkings: a hit puts the
// document into quarantine (kept only in memory, nothing stored or uploaded) and the user is asked. This is a
// hint, not legal advice: a document without a hit may still be classified, so the user also confirms
// "Contains no classified information" before anything is saved.
//
// Case matters for the English single words (SECRET, CONFIDENTIAL, RESTRICTED, CUI): as markings they are written
// in capitals, in running text the lower-case words are ordinary English.

const RULES = [
  // German (VS = Verschlusssache)
  { code: "vs-nfd", label: "VS-NfD", re: /\bVS\s*[-–]?\s*NfD\b/gi },
  { code: "vs-nfd", label: "VS-NfD", re: /\bnur\s+f(?:ü|ue)r\s+den\s+Dienstgebrauch\b/gi },
  { code: "vs-vertraulich", label: "VS-Vertraulich", re: /\bVS\s*[-–]?\s*Vertraulich\b/gi },
  { code: "geheim", label: "Geheim", re: /\b(?:VS\s*[-–]?\s*)?(?:STRENG\s+)?GEHEIM\b/g },
  { code: "geheim", label: "Streng Geheim", re: /\bStreng\s+geheim\b/gi },
  // US
  { code: "cui", label: "CUI", re: /\bCUI\b/g },
  { code: "cui", label: "CUI", re: /\bControlled\s+Unclassified\s+Information\b/gi },
  { code: "fouo", label: "FOUO", re: /\bFOUO\b/gi },
  { code: "fouo", label: "FOUO", re: /\bFor\s+Official\s+Use\s+Only\b/gi },
  { code: "secret", label: "SECRET", re: /\b(?:TOP\s+)?SECRET\b/g },
  { code: "confidential", label: "CONFIDENTIAL", re: /\bCONFIDENTIAL\b/g },
  { code: "noforn", label: "NOFORN", re: /\bNOFORN\b/g },
  { code: "les", label: "Law Enforcement Sensitive", re: /\bLaw\s+Enforcement\s+Sensitive\b/gi },
  { code: "restricted", label: "RESTRICTED", re: /\b(?:NATO\s+)?RESTRICTED\b/g },
  // US distribution statements B–F (A = approved for public release is fine)
  { code: "distribution", label: "Distribution Statement", re: /\bDISTRIBUTION\s+STATEMENT\s+([B-F])\b/gi },
  { code: "distribution", label: "Distribution Statement", re: /\bDistribution\s+authori[sz]ed\s+to\s+(?:U\.?S\.?\s+Government|DoD|Department\s+of\s+Defense)/gi },
];

const PUBLIC = /\bDISTRIBUTION\s+STATEMENT\s+A\b|\bapproved\s+for\s+public\s+release\b/i;

/**
 * pages: array of page texts (or one string). → { hits: [{ code, label, page (1-based), snippet }], publicRelease }
 * At most 3 hits per code are listed.
 */
export function detectMarkings(pages) {
  const list = Array.isArray(pages) ? pages : [pages];
  const hits = [], perCode = new Map();
  list.forEach((text, i) => {
    const s = String(text || "");
    for (const r of RULES) {
      r.re.lastIndex = 0;
      for (const m of s.matchAll(r.re)) {
        if ((perCode.get(r.code) || 0) >= 3) break;
        if (r.code === "secret" && /UN\s*$/.test(s.slice(Math.max(0, m.index - 3), m.index))) continue;
        perCode.set(r.code, (perCode.get(r.code) || 0) + 1);
        const a = Math.max(0, m.index - 30), b = Math.min(s.length, m.index + m[0].length + 30);
        hits.push({ code: r.code, label: r.code === "distribution" && m[1] ? `Distribution Statement ${m[1].toUpperCase()}` : r.label, page: i + 1, snippet: s.slice(a, b).replace(/\s+/g, " ").trim() });
      }
    }
  });
  return { hits, publicRelease: list.some((t) => PUBLIC.test(String(t || ""))) };
}
