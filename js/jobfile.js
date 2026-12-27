// 국민연금 '가입 사업장 내역' 파일(.csv)을 이 PC에서 바로 읽어 지역별 큰 사업장으로 정리 — 자동 수집이 막혔을 때 쓰는 방법
// (scripts/jobs.py 와 같은 계산 · 결과는 data/jobs.json 과 같은 모양)
import { REGIONS, nowCode } from "./regions.js";

const TOP = 30;
// 나뉜 구의 옛 번호 → 새 구들 (동 이름으로 가름)
const SPLIT = { 41590: ["41591", "41593", "41595", "41597"], 41190: ["41192", "41194", "41196"], 28110: ["28125", "28155"], 28140: ["28125"], 28260: ["28275", "28290"] };
const num = (s) => +String(s || "").replace(/[^\d]/g, "") || 0;
const town = (a) => { const t = String(a || "").split(/\s+/).filter(Boolean); return t.slice(2).find((x) => /[가-힣0-9](동|읍|면|가)$/.test(x)) || (t.length > 2 ? t[t.length - 1] : ""); };
// 한 줄 나누기 ("a, b" 처럼 따옴표 안에 쉼표가 있는 칸까지)
function cells(line) {
  if (!line.includes('"')) return line.split(",");
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur); return out;
}
async function encodingOf(file) {
  const b = new Uint8Array(await file.slice(0, 60000).arrayBuffer());
  if (b[0] === 0x50 && b[1] === 0x4b) throw new Error("압축 파일이에요. 압축을 풀고 안에 있는 .csv 파일을 넣어 주세요");
  try { new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, b.length), { stream: true }); return "utf-8"; } catch (e) { return "euc-kr"; }
}
const rateOf = (ym) => { const y = +ym.slice(0, 4); return y <= 2025 ? 0.09 : Math.min(0.13, 0.09 + 0.005 * (y - 2025)); };
const capOf = (ym) => (ym >= "202607" && ym < "202707" ? 659 : ym >= "202507" && ym < "202607" ? 637 : null);

// dongs: 지역번호 → [[동, 인구, 세대]…] (인구 자료)
export async function readJobFile(file, dongs, onProgress) {
  const dec = new TextDecoder(await encodingOf(file)), kid = new Map();
  Object.entries(SPLIT).forEach(([old, kids]) => kids.forEach((c) => (dongs(c) || []).forEach(([n, p]) => { const k = old + "|" + n, b = kid.get(k); if (!b || p > b[1]) kid.set(k, [c, p]); })));
  const known = new Set(REGIONS.map((r) => r[0])), by = {};
  let H = null, ym = "", seen = 0, rest = "", read = 0;
  const take = (line) => {
    if (!line) return;
    const r = cells(line);
    if (!H) {
      const h = r.map((x) => x.replace(/[\s_\ufeff]/g, "")), f = (...ns) => { for (const n of ns) { const i = h.findIndex((x) => x.startsWith(n)); if (i >= 0) return i; } return -1; };
      H = { ym: f("자료생성년월"), nm: f("사업장명"), st: f("사업장가입상태코드", "가입상태"), ad: f("사업장지번상세주소"), code: f("고객법정동주소코드", "법정동주소코드"), biz: f("사업장업종코드명", "업종코드명"), n: f("가입자수"), pay: f("당월고지금액") };
      if ([H.nm, H.ad, H.code, H.n, H.pay].some((i) => i < 0)) throw new Error("국민연금 '가입 사업장 내역' 파일이 아닌 것 같아요 (칸 이름이 달라요)");
      return;
    }
    if (!ym && H.ym >= 0) ym = String(r[H.ym] || "").replace(/\D/g, "").slice(0, 6);
    const n = num(r[H.n]); if (n < 3 || (H.st >= 0 && String(r[H.st]).trim().startsWith("2"))) return;
    seen++;
    const old = String(r[H.code] || "").replace(/\D/g, "").slice(0, 5), dong = town(r[H.ad]);
    const code = SPLIT[old] ? (kid.get(old + "|" + dong) || [SPLIT[old].length === 1 ? SPLIT[old][0] : ""])[0] : nowCode(old);
    if (!known.has(code)) return;
    const o = by[code] || (by[code] = { n: 0, emp: 0, pay: 0, top: [], min: 0 }), pay = num(r[H.pay]);
    o.n++; o.emp += n; o.pay += pay;
    if (o.top.length < TOP * 4 || n > o.min) {
      o.top.push([n, pay, String(r[H.nm]).replace(/\s+/g, " ").trim().slice(0, 40), H.biz >= 0 ? String(r[H.biz]).replace(/\s+/g, " ").trim().slice(0, 26) : "", dong]);
      if (o.top.length > TOP * 8) { o.top.sort((a, b) => b[0] - a[0]); o.top.length = TOP; o.min = o.top[TOP - 1][0]; }
    }
  };
  const rd = file.stream().getReader();
  for (;;) {
    const { done, value } = await rd.read();
    rest += done ? dec.decode() : dec.decode(value, { stream: true });
    const lines = rest.split(/\r?\n/); rest = done ? "" : lines.pop();
    lines.forEach(take);
    if (done) break;
    read += value.length; if (onProgress) onProgress(Math.min(1, read / file.size));
    await new Promise((ok) => setTimeout(ok, 0));      // 화면이 멈추지 않게 숨 돌리기
  }
  if (Object.keys(by).length < 100) throw new Error("파일에서 지역을 거의 알아보지 못했어요. 전국 파일이 맞는지 확인해 주세요");
  const rate = rateOf(ym), won = (p, n) => (n && p ? Math.round(p / n / rate / 10000) : 0), out = {};
  Object.keys(by).sort().forEach((c) => { const o = by[c]; o.top.sort((a, b) => b[0] - a[0]); out[c] = { n: o.n, emp: o.emp, inc: won(o.pay, o.emp), top: o.top.slice(0, TOP).map(([n, p, nm, biz, d]) => [nm, n, won(p, n), biz, d]) }; });
  return { ym, source: "국민연금공단 가입 사업장 내역", rate, cap: capOf(ym), mine: true, count: seen, byCode: out };
}
