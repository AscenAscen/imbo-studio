// 통합 검색 — 띄어쓰기 무시, 대소문자 무시, 조사 떼기, 동의어
const PARTICLES = ["으로", "에서", "에게", "까지", "부터", "보다", "처럼", "은", "는", "이", "가", "을", "를", "의", "에", "로", "와", "과", "도", "만"];

export function norm(s) {
  return String(s || "").toLowerCase().replace(/\s+/g, "");
}

// 원래 글자 위치를 기억하면서 띄어쓰기를 지움 (하이라이트용)
function normWithMap(text) {
  const map = [];
  let n = "";
  const t = String(text || "");
  for (let i = 0; i < t.length; i++) {
    if (/\s/.test(t[i])) continue;
    n += t[i].toLowerCase();
    map.push(i);
  }
  return { n, map };
}

function stripParticle(tok) {
  if (tok.length <= 2) return tok;
  for (const p of PARTICLES) {
    if (tok.endsWith(p) && tok.length - p.length >= 2) return tok.slice(0, -p.length);
  }
  return tok;
}

// 검색어 → 단어마다 [그 단어 + 동의어들]
export function parseQuery(q, synonymGroups) {
  const groups = (synonymGroups || []).map((g) => g.map(norm).filter(Boolean));
  return String(q || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => {
      const t = norm(raw);
      const base = stripParticle(t);
      const set = new Set([t, base]);
      for (const g of groups) {
        if (g.includes(t) || g.includes(base)) g.forEach((x) => set.add(x));
      }
      return [...set].filter(Boolean);
    });
}

// 카드가 모든 검색 단어를 포함하는지 + 점수
export function matchCard(card, terms, extraText) {
  if (!terms.length) return null;
  const title = norm(card.title);
  const all = norm([card.title, card.body, (card.free || []).join(" "), extraText || ""].join(" "));
  let score = 0;
  for (const variants of terms) {
    const hit = variants.find((v) => all.includes(v));
    if (!hit) return null;
    score += variants.some((v) => title.includes(v)) ? 3 : 1;
  }
  return score;
}

// 본문에서 검색어 주변만 잘라 하이라이트
export function snippet(text, terms, len = 90) {
  const t = String(text || "");
  if (!t) return "";
  const { n, map } = normWithMap(t);
  const ranges = [];
  for (const variants of terms) {
    for (const v of variants) {
      let from = 0, idx;
      while (v && (idx = n.indexOf(v, from)) !== -1) {
        ranges.push([map[idx], map[idx + v.length - 1] + 1]);
        from = idx + v.length;
      }
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const first = ranges.length ? ranges[0][0] : 0;
  const start = Math.max(0, first - Math.floor(len / 3));
  const end = Math.min(t.length, start + len);
  let out = "", pos = start;
  for (const [a, b] of ranges) {
    if (b <= pos || a >= end) continue;
    const aa = Math.max(a, pos), bb = Math.min(b, end);
    out += esc(t.slice(pos, aa)) + "<mark>" + esc(t.slice(aa, bb)) + "</mark>";
    pos = bb;
  }
  out += esc(t.slice(pos, end));
  return (start > 0 ? "…" : "") + out + (end < t.length ? "…" : "");
}

export function highlight(text, terms) {
  return snippet(text, terms, 100000).replace(/^…|…$/g, "");
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
