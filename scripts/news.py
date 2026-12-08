"""임보 스튜디오 — 호재 뉴스 자동 수집

호재 카드의 '뉴스 검색어'(없으면 호재 이름)와 설정의 추가 키워드로
뉴스를 찾아 (네이버 API HUB 키가 있으면 네이버, 없으면 구글 뉴스 RSS — 키 필요 없음) 기사 제목·링크·날짜·언론사만 Firestore(imbo_news)에 저장합니다.
기사 본문은 저장하지 않습니다. 90일 지난 기사 중 '출처로 추가'하지 않은 것은 지웁니다.
"""
import email.utils, hashlib, html, json, os, re, sys, time, urllib.parse
import xml.etree.ElementTree as ET

import requests

DAYS_KEEP = 90        # 이 기간이 지난 기사는 정리
DAYS_FRESH = 30       # 이보다 오래된 기사는 새로 넣지 않음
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
                     params={"q": kw, "hl": "ko", "gl": "KR", "ceid": "KR:ko"},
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
    for w in extra:
        if str(w).strip():
            kws.setdefault(str(w).strip(), set())

    added, errors = 0, []
    fresh_limit = now - DAYS_FRESH * 86400000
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
            if pub < fresh_limit:
                continue
            doc_id = hashlib.sha1(link.encode()).hexdigest()[:24]
            ok = fs.create(f"imbo_news/{doc_id}", {
                "title": it["title"], "link": link,
                "source": it.get("source") or source_of(link), "pub": pub, "at": now, "kw": kw,
                "cards": sorted(cards), "status": "new",
            })
            added += 1 if ok else 0
        time.sleep(0.15)

    # 오래된 기사 정리 (출처로 쓴 기사는 남김)
    removed = 0
    for d in fs.query("imbo_news", "at", "LESS_THAN", now - DAYS_KEEP * 86400000):
        if d.get("status") != "used":
            fs.delete(f"imbo_news/{d['_id']}")
            removed += 1

    fs.put("imbo_settings/news_status", {"lastRun": now, "added": added, "removed": removed,
                                         "via": "naver" if use_naver else "google",
                                         "kwCount": len(kws), "error": "; ".join(errors)[:500]})
    print(f"검색어 {len(kws)}개 · 새 기사 {added}건 · 정리 {removed}건" + (f" · 오류 {len(errors)}건" if errors else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
