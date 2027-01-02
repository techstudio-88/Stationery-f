/**
 * Rough Latin → Devanagari transliteration.
 *
 * Used only to pre-fill the "Hindi name" box when a scanned barcode comes back
 * with an English name and no Hindi one (Open Food Facts often has none for
 * Indian stationery). It is deliberately simple, and the value it produces is
 * always shown as *auto-filled* — highlighted and editable — so the shopkeeper
 * can correct it in one tap.
 */

const CONS: Record<string, string> = {
  k: 'क', kh: 'ख', g: 'ग', gh: 'घ', ng: 'ङ',
  c: 'क', ch: 'च', j: 'ज', jh: 'झ', ny: 'ञ',
  t: 'त', th: 'थ', d: 'द', dh: 'ध', n: 'न',
  p: 'प', ph: 'फ', b: 'ब', bh: 'भ', m: 'म',
  y: 'य', r: 'र', l: 'ल', v: 'व', w: 'व',
  sh: 'श', s: 'स', h: 'ह', z: 'ज़', f: 'फ़', q: 'क़', x: 'क्ष',
};

const VOW: Record<string, string> = {
  a: '', aa: 'ा', i: 'ि', ee: 'ी', u: 'ु', oo: 'ू',
  e: 'े', ey: 'े', ai: 'ै', o: 'ो', au: 'ौ', ri: 'ृ',
};

const VOW_START: Record<string, string> = {
  a: 'अ', aa: 'आ', i: 'इ', ee: 'ई', u: 'उ', oo: 'ऊ',
  e: 'ए', ey: 'ए', ai: 'ऐ', o: 'ओ', au: 'औ',
};

export function hasDevanagari(s: string | null | undefined): boolean {
  return !!s && /[\u0900-\u097F]/.test(s);
}

function matchFrom(word: string, i: number, table: Record<string, string>): [string, string] | null {
  for (const len of [3, 2, 1]) {
    const chunk = word.slice(i, i + len).toLowerCase();
    if (table[chunk] !== undefined) return [chunk, table[chunk]];
  }
  return null;
}

function isConsonantish(ch: string): boolean {
  return !!ch && !'aeiou'.includes(ch) && /[a-z]/.test(ch);
}

/** "Soya Chunks" → "सोय चंक्स" (best effort). Devanagari passes through. */
export function latinToDevanagari(input: string): string {
  const text = (input || '').trim();
  if (!text) return '';
  if (hasDevanagari(text)) return text;
  if (!/[A-Za-z]/.test(text)) return text;

  return text
    .split(/(\s+)/)
    .map((token) => {
      if (!token.trim()) return token;
      const word = token.toLowerCase().replace(/[^a-z0-9]/g, '');
      const suffix = token.slice(word.length);
      if (!word) return token;
      let out = '';
      let i = 0;
      while (i < word.length) {
        const ch = word[i];
        if (!/[a-z]/.test(ch)) {
          out += ch; // digits & leftovers
          i += 1;
          continue;
        }
        const cons = matchFrom(word, i, CONS);
        const vow = matchFrom(word, i, VOW);
        if (!cons && vow) {
          out += VOW_START[vow[0]] ?? '';
          i += vow[0].length;
          continue;
        }
        if (!cons) {
          out += ch;
          i += 1;
          continue;
        }
        const [cKey, cChar] = cons;
        i += cKey.length;

        const v = matchFrom(word, i, VOW);
        const nextCh = word[i] ?? '';
        const nextIsConsonant = isConsonantish(nextCh) || matchFrom(word, i, CONS) !== null;

        if (v) {
          const [vKey, vChar] = v;
          if (vChar === '' && nextIsConsonant) {
            // inherent 'a' disappears: न्, त् …  (n/m before a consonant → anusvara)
            out += cKey === 'n' || cKey === 'm' ? 'ं' : cChar + '्';
          } else {
            out += cChar + vChar;
          }
          i += vKey.length;
          continue;
        }
        if (nextIsConsonant) {
          out += cKey === 'n' || cKey === 'm' ? 'ं' : cChar + '्';
          continue;
        }
        // consonant at the end of the word: Hindi drops the final 'a'
        out += cChar;
      }
      return out + suffix;
    })
    .join('');
}

/** The three name boxes a scanned product should pre-fill. */
export function namesFromLatin(name: string, hiName?: string | null): { name: string; name_hi: string; name_hinglish: string } {
  const en = (name || '').trim();
  if (!en) return { name: '', name_hi: '', name_hinglish: '' };
  const hi = (hiName || '').trim();
  return {
    name: en,
    name_hi: hasDevanagari(hi) ? hi : hasDevanagari(en) ? en : latinToDevanagari(en),
    name_hinglish: en,
  };
}