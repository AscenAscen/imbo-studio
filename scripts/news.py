"""임보 스튜디오 — 호재 뉴스 자동 수집

호재 카드의 '뉴스 검색어'(없으면 호재 이름)와 뉴스 탭에 등록한 키워드로
뉴스를 찾아 (네이버 API HUB 키가 있으면 네이버, 없으면 구글 뉴스 RSS — 키 필요 없음) 기사 제목·링크·날짜·언론사만 Firestore(imbo_news)에 저장합니다.
기사 본문은 저장하지 않습니다. 90일 지난 기사 중 '출처로 추가'하지 않은 것은 지웁니다.

· 한 기사가 여러 호재·키워드에 걸리면 모두에 연결합니다. 제외 단어가 제목에 있으면 모으지 않습니다.
· 언론사만 다른 같은 소식은 한 건으로 묶고 몇 곳에서 더 났는지(more · moreSrc)만 적습니다.
"""
import email.utils, hashlib, html, json, os, re, sys, time, urllib.parse
import xml.etree.ElementTree as ET

import requests

DAYS_KEEP = 90        # 이 기간이 지난 기사는 정리
DAYS_FRESH = 14       # 이보다 오래된 기사는 새로 넣지 않음
DAYS_LOOK = 19        # 새 기사를 견줘 볼 지난 기사 기간
DAYS_SAME = 4         # 이 날수 안에 난 비슷한 제목이면 같은 소식으로 봄
SAME = 0.5            # 제목이 이만큼 비슷하면 같은 소식 (0~1)
MAX_KW = 80           # 한 번에 찾는 검색어 수 (네이버 하루 25,000회 한도 안쪽)
PER_KW = 20

SOURCES = {
    "yna.co.kr": "연합뉴스", "hankyung.com": "한국경제", "mk.co.kr": "매일경제", "chosun.com": "조선일보",
    "biz.chosun.com": "조선비즈", "joongang.co.kr": "중앙일보", "donga.com": "동아일보", "hani.co.kr": "한겨레",
    "khan.co.kr": "경향신문", "sedaily.com": "서울경제", "mt.co.kr": "머니투데이", "edaily.co.kr": "이데일리",
    "newsis.com": "뉴시스", "news1.kr": "뉴스1", "asiae.co.kr": "아시아경제", "fnnews.com": "파이낸셜뉴스",
    "heraldcorp.com": "헤럴드경제", "kbs.co.kr": "KBS", "imbc.com": "MBC", "sbs.co.kr": "SBS", "ytn.co.kr": "YTN",
    "etoday.co.kr": "이투데이", "dt.co.kr": "디지털타임스", "ajunews.com": "아주경제", "seoul.co.kr": "서울신문",
    "kmib.co.kr": "국민일보", "segye.com": "세계일보", "munhwa.com": "문화일보", "nocutnews.co.kr": "노컷뉴스",
    "hankookilbo.com": "한국일보", "kyeonggi.com": "경기일보", "kgnews.co.kr": "경기신문", "joongboo.com": "중부일보",
    "news.naver.com": "네이버뉴스", "n.news.naver.com": "네이버뉴스",
}


def clean(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


def source_of(url):
    host = urllib.parse.urlparse(url).netloc.lower()
    host = host[4:] if host.startswith("www.") else host
    for dom, name in SOURCES.items():
        if host == dom or host.endswith("." + dom):
            return name
    return host


# ───────── Firestore (REST) ─────────
def to_fs(v):
    if isinstance(v, bool):
        return {"booleanValue": v}
    if isinstance(v, int):
        return {"integerValue": str(v)}
    if isinstance(v, float):
        return {"doubleValue": v}
    if isinstance(v, list):
        return {"arrayValue": {"values": [to_fs(x) for x in v]}}
    if v is None:
        return {"nullValue": None}
    return {"stringValue": str(v)}


def from_fs(v):
    if "stringValue" in v:
        return v["stringValue"]
    if "integerValue" in v:
        return int(v["integerValue"])
    if "doubleValue" in v:
        return v["doubleValue"]
    if "booleanValue" in v:
        return v["booleanValue"]
    if "arrayValue" in v:
        return [from_fs(x) for x in v["arrayValue"].get("values", [])]
    if "mapValue" in v:
        return {k: from_fs(x) for k, x in v["mapValue"].get("fields", {}).items()}
    return None


class Fs:
    def __init__(self, info):
        from google.oauth2 import service_account
        from google.auth.transport.requests import AuthorizedSession
        cred = service_account.Credentials.from_service_account_info(info, scopes=["https://www.googleapis.com/auth/datastore"])
        self.s = AuthorizedSession(cred)
        self.root = f"projects/{info['project_id']}/databases/(default)/documents"
        self.base = f"https://firestore.googleapis.com/v1/{self.root}"

    def get(self, path):
        r = self.s.get(f"{self.base}/{path}", timeout=30)
        if r.status_code == 404:
            return None
        r.raise_for_status()
        return {k: from_fs(v) for k, v in (r.json().get("fields") or {}).items()}

    def query(self, col, field, op, value):
        body = {"structuredQuery": {"from": [{"collectionId": col}],
                                    "where": {"fieldFilter": {"field": {"fieldPath": field}, "op": op, "value": to_fs(value)}}}}
        r = self.s.post(f"{self.base}:runQuery", json=body, timeout=60)
        r.raise_for_status()
        out = []
        for row in r.json():
            d = row.get("document")
            if d:
                f = {k: from_fs(v) for k, v in (d.get("fields") or {}).items()}
                f["_id"] = d["name"].rsplit("/", 1)[1]
                out.append(f)
        return out

    def create(self, path, data):
        """없을 때만 만들기. 이미 있으면 False"""
        r = self.s.patch(f"{self.base}/{path}", params={"currentDocument.exists": "false"},
                         json={"fields": {k: to_fs(v) for k, v in data.items()}}, timeout=30)
        if r.status_code in (400, 409) and ("FAILED_PRECONDITION" in r.text or "ALREADY_EXISTS" in r.text):
            return False
        r.raise_for_status()
        return True

    def update(self, path, data):
        """이미 있는 문서의 고른 칸만 고침 (사람이 지운 문서를 되살리지 않게, 없으면 넘어감)"""
        q = [("updateMask.fieldPaths", k) for k in data] + [("currentDocument.exists", "true")]
        r = self.s.patch(f"{self.base}/{path}", params=q, json={"fields": {k: to_fs(v) for k, v in data.items()}}, timeout=30)
        if r.status_code in (400, 404, 409) and ("FAILED_PRECONDITION" in r.text or "NOT_FOUND" in r.text):
            return False
        r.raise_for_status()
        return True

    def put(self, path, data):
        r = self.s.patch(f"{self.base}/{path}", json={"fields": {k: to_fs(v) for k, v in data.items()}}, timeout=30)
        r.raise_for_status()

    def delete(self, path):
        self.s.delete(f"{self.base}/{path}", timeout=30)


# ───────── 뉴스 찾기 ─────────
def naver(kw, cid, secret):
    """네이버 뉴스 검색. 새 키(NAVER API HUB)를 먼저, 안 되면 예전 개발자센터 키 방식으로"""
    tries = [
        ("https://naverapihub.apigw.ntruss.com/search/v1/news", {"X-NCP-APIGW-API-KEY-ID": cid, "X-NCP-APIGW-API-KEY": secret}),
        ("https://openapi.naver.com/v1/search/news.json", {"X-Naver-Client-Id": cid, "X-Naver-Client-Secret": secret}),
    ]
    last = None
    for url, headers in tries:
        r = requests.get(url, params={"query": kw, "display": PER_KW, "sort": "date"}, headers=headers, timeout=20)
        if r.status_code == 429:
            time.sleep(2)
            return []
        if r.status_code in (401, 403):
            last = r
            continue
        r.raise_for_status()
        return [{"title": clean(it.get("title")), "link": it.get("originallink") or it.get("link"),
                 "pub": it.get("pubDate"), "source": None} for it in r.json().get("items", [])]
    raise RuntimeError(f"네이버 키 인증 실패 ({last.status_code if last is not None else '?'})")


def google(kw):
    """구글 뉴스 RSS (키 필요 없음)"""
    r = requests.get("https://news.google.com/rss/search",
                     params={"q": f"{kw} when:{DAYS_FRESH}d", "hl": "ko", "gl": "KR", "ceid": "KR:ko"},
                     headers={"User-Agent": "Mozilla/5.0 (imbo-studio news)"}, timeout=20)
    r.raise_for_status()
    out = []
    for it in list(ET.fromstring(r.content).iter("item"))[:PER_KW]:
        title = clean(it.findtext("title"))
        src = it.findtext("source") or ""
        if src and title.endswith(" - " + src):
            title = title[: -len(src) - 3]
        out.append({"title": title, "link": it.findtext("link"), "pub": it.findtext("pubDate"), "source": src.strip() or None})
    return out


# ───────── 같은 소식 묶기 ─────────
PLACES = [r"gtx-?([a-z])", r"(\d+)(?:단지|차)(?![가-힣])", r"(\d+)구역", r"(\d+)공구", r"(\d+)단계", r"(\d+)호선", r"([가-힣]{2,4})동(?![가-힣])", r"([가-힣]{2,6})역(?![가-힣])", r"(\d{1,2})월"]


def grams(title, kws):
    """제목을 두 글자씩 쪼갠 것 (괄호·기호와 검색어는 빼고)"""
    t = re.sub(r"\[[^\]]*\]|\([^)]*\)|【[^】]*】", " ", title.lower())
    n = re.sub(r"[^가-힣a-z0-9]", "", t)
    for k in kws:
        k = re.sub(r"[^가-힣a-z0-9]", "", k.lower())
        if k and k in n and len(n) - len(k) >= 8:
            n = n.replace(k, " ")
    return {w[i:i + 2] for w in n.split() for i in range(len(w) - 1)}


def places(title):
    t = title.lower()
    return [set(re.findall(p, t)) for p in PLACES]


def same_news(a, b):
    """a, b: {g: 두 글자 모음, p: 장소·번호, pub, cards, kw}"""
    if abs(a["pub"] - b["pub"]) > DAYS_SAME * 86400000 or not a["g"] or not b["g"]:
        return 0
    if any(x and y and not x & y for x, y in zip(a["p"], b["p"])):     # 목련2단지 ↔ 목련3단지, GTX-B ↔ GTX-C 는 다른 소식
        return 0
    s = 2 * len(a["g"] & b["g"]) / (len(a["g"]) + len(b["g"]))
    near = bool(set(a["cards"]) & set(b["cards"])) or a["kw"] == b["kw"]
    return s if s >= (SAME if near else SAME + 0.2) else 0


def main():
    cid = os.environ.get("NAVER_CLIENT_ID", "").strip()
    secret = os.environ.get("NAVER_CLIENT_SECRET", "").strip()
    sa = os.environ.get("FIREBASE_SERVICE_ACCOUNT", "").strip()
    use_naver = bool(cid and secret)
    print("뉴스 찾는 곳:", "네이버 (API HUB)" if use_naver else "구글 뉴스 RSS (네이버 키 없음)")
    if not sa:
        print("FIREBASE_SERVICE_ACCOUNT 가 비어 있어요. Firebase 서비스 계정 키(JSON)를 GitHub Secrets 에 넣어 주세요.")
        return 1
    fs = Fs(json.loads(sa))
    now = int(time.time() * 1000)

    # 검색어 → 연결할 호재 카드들
    kws = {}
    for c in fs.query("imbo_cards", "type", "EQUAL", "hojae"):
        if c.get("deleted"):
            continue
        words = [w.strip() for w in re.split(r"[,\n]", c.get("newsKw") or "") if w.strip()] or [c.get("title", "").strip()]
        for w in words:
            if w:
                kws.setdefault(w, set()).add(c["_id"])
    st = fs.get("imbo_settings/news") or {}
    try:
        extra = json.loads(st.get("json") or "[]")
    except ValueError:
        extra = []
    try:
        ban = [str(w).strip().lower() for w in json.loads(st.get("ex") or "[]") if str(w).strip()]      # 제목에 있으면 모으지 않을 말
    except ValueError:
        ban = []
    for w in extra:
        if str(w).strip():
            kws.setdefault(str(w).strip(), set())

    # ① 모두 찾아서 기사(링크)마다 걸린 호재를 모음
    found, errors = {}, []
    fresh_limit = now - DAYS_FRESH * 86400000
    words = list(kws)
    for kw, cards in list(kws.items())[:MAX_KW]:
        try:
            items = naver(kw, cid, secret) if use_naver else google(kw)
        except Exception as e:  # 한 검색어가 실패해도 나머지는 계속
            errors.append(f"{kw}: {e}")
            continue
        for it in items:
            link = it.get("link")
            if not link or not it.get("title"):
                continue
            try:
                pub = int(email.utils.parsedate_to_datetime(it.get("pub")).timestamp() * 1000)
            except Exception:
                pub = now
            if pub < fresh_limit or any(w in it["title"].lower() for w in ban):
                continue
            i = hashlib.sha1(link.encode()).hexdigest()[:24]
            f = found.setdefault(i, {"title": it["title"], "link": link, "source": it.get("source") or source_of(link), "pub": pub, "at": now, "kw": kw, "kws": [], "cards": set(), "status": "new"})
            f["cards"] |= cards
            f["kws"].append(kw)
        time.sleep(0.15)

    # ② 지난 기사와 견줘서: 이미 있으면 호재만 더하고, 같은 소식이면 묶고, 아니면 새로 넣음
    def mark(d):
        return json.dumps([sorted(d["cards"]), sorted(d["kws"]), d["more"]])

    def prep(d):
        d["kws"] = set(d.get("kws") or [d.get("kw") or ""])
        d["cards"], d["more"], d["moreSrc"], d["seen"] = set(d.get("cards") or []), int(d.get("more") or 0), list(d.get("moreSrc") or []), list(d.get("seen") or [])
        d["g"], d["p"], d["_was"] = grams(d["title"], words), places(d["title"]), mark(d)
        return d

    old = {}
    for d in fs.query("imbo_news", "pub", "GREATER_THAN", now - DAYS_LOOK * 86400000):
        if d.get("title") and d.get("pub"):
            old[d["_id"]] = prep(d)
    reps = sorted(old.values(), key=lambda d: d["pub"])
    seen = {x for d in reps for x in d["seen"]}
    added = merged = 0

    def join(rep, d, i):
        rep["cards"] |= d["cards"]
        rep["kws"] |= d["kws"]
        rep["more"] += 1 + d.get("more", 0)
        rep["seen"] = (rep["seen"] + [i])[-80:]
        for x in [d.get("source")] + d.get("moreSrc", []):
            if x and x != rep.get("source") and x not in rep["moreSrc"] and len(rep["moreSrc"]) < 12:
                rep["moreSrc"].append(x)

    def twin(d, pool):
        best = max(pool, key=lambda r: same_news(r, d), default=None)
        return best if best and same_news(best, d) else None

    # 예전에 언론사 수만큼 쌓인 새 기사도 한 건으로 묶음 (묶인 것은 숨김)
    live = []
    for d in reps:
        if d.get("status") == "hidden" and d["_id"] in seen:      # 이미 다른 기사에 묶여 숨긴 것
            continue
        r = twin(d, live) if d.get("status") == "new" and not d["more"] else None
        if r:
            join(r, d, d["_id"])
            fs.update(f"imbo_news/{d['_id']}", {"status": "hidden"})
            merged += 1
        else:
            live.append(d)
    for i, f in sorted(found.items(), key=lambda x: x[1]["pub"]):
        if i in seen or i in old:                                 # 이미 있는 기사 → 새로 걸린 호재만 더함 (묶인 기사면 대표 기사에)
            r = next((d for d in live if i in d["seen"]), None) or old.get(i)
            if r:
                r["cards"] |= f["cards"]
                r["kws"] |= set(f["kws"])
            continue
        d = prep(f)
        r = twin(d, live)
        if r:
            join(r, d, i)
            seen.add(i)
            merged += 1
            continue
        d["_id"], d["_new"] = i, True
        live.append(d)
    for d in live:
        if d.get("_new"):
            data = {k: d[k] for k in ("title", "link", "source", "pub", "at", "kw", "status")}
            data["cards"], data["kws"] = sorted(d["cards"]), sorted(d["kws"])
            if d["more"]:
                data.update(more=d["more"], moreSrc=d["moreSrc"], seen=d["seen"])
            added += 1 if fs.create(f"imbo_news/{d['_id']}", data) else 0
        elif d["_was"] != mark(d):
            fs.update(f"imbo_news/{d['_id']}", {"cards": sorted(d["cards"]), "kws": sorted(d["kws"]), **({"more": d["more"], "moreSrc": d["moreSrc"], "seen": d["seen"]} if d["more"] else {})})

    # 오래된 기사 정리 (출처로 쓴 기사는 남김)
    removed = 0
    for d in fs.query("imbo_news", "at", "LESS_THAN", now - DAYS_KEEP * 86400000):
        if d.get("status") != "used":
            fs.delete(f"imbo_news/{d['_id']}")
            removed += 1

    fs.put("imbo_settings/news_status", {"lastRun": now, "added": added, "merged": merged, "removed": removed,
                                         "via": "naver" if use_naver else "google",
                                         "kwCount": len(kws), "error": "; ".join(errors)[:500]})
    print(f"검색어 {len(kws)}개 · 새 기사 {added}건 · 같은 소식 묶음 {merged}건 · 정리 {removed}건" + (f" · 오류 {len(errors)}건" if errors else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
