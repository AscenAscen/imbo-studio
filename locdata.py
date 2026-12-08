#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
임보 스튜디오 — 입지 자료 자동 수집 (한 달에 한 번)

  ① 인구: 시군구별 최근 10년(매년 12월) + 최신 달 인구·세대수, 그리고 최신 달 법정동별 인구
     자료: 행정안전부 법정동별 주민등록 인구 및 세대현황 (단지 아틀라스와 같은 API, 같은 방식)
  ② 종합병원: 상급종합병원·종합병원 위치 (건강보험심사평가원 병원정보서비스)

  · 인증키: GitHub Secrets 의 DATA_GO_KR_KEY (공공데이터포털 일반 인증키 — 아틀라스의 MOLIT_API_KEY 와 같은 값)
  · 한 번에 다 못 받으면 받은 만큼 저장하고, 다음 실행 때 이어서 받습니다.
  결과: data/population.json · data/hospitals.json · data/data_status.json
"""
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

BASE = "https://apis.data.go.kr/1741000/stdgPpltnHhStus"
OPS = ["selectStdgPpltnHhStus", "getStdgPpltnHhStus", ""]
LVS = ["2", "6", "3"]
TIMEOUT_SEC = 25
DELAY_SEC = 0.15
ROWS = 100
YEARS = 10
TIME_BUDGET = 40 * 60       # 한 번 실행에서 쓰는 최대 시간 (초)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
POP = os.path.join(DATA, "population.json")
HOSP = os.path.join(DATA, "hospitals.json")
STATUS = os.path.join(DATA, "data_status.json")
KST = dt.timezone(dt.timedelta(hours=9))
T0 = time.time()


def now():
    return dt.datetime.now(KST)


def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def write_json(path, obj, indent=None):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=indent, separators=None if indent else (",", ":"))
    os.replace(tmp, path)


def key():
    k = (os.environ.get("DATA_GO_KR_KEY") or "").strip()
    return k if "%" in k else urllib.parse.quote(k, safe="")


def ym_add(ym, d):
    y, m = divmod(int(ym[:4]) * 12 + int(ym[4:]) - 1 + d, 12)
    return f"{y}{m + 1:02d}"


def out_of_time():
    return time.time() - T0 > TIME_BUDGET


class ApiError(Exception):
    pass


def http(url):
    req = urllib.request.Request(url, headers={"User-Agent": "apt-dashboard", "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SEC) as r:
            return r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:   # 400 등: 서버가 보낸 오류 문장을 함께 남김
        body = ""
        try:
            body = e.read().decode("utf-8", "replace")
        except Exception:
            pass
        body = re.sub(r"\s+", " ", body)[:300]
        raise ApiError(f"HTTP {e.code} · {body}")


# ── 응답 읽기 (JSON 이든 XML 이든, 칸 이름이 무엇이든 최대한 알아서 찾음) ──
def items_of(body):
    body = body.strip()
    if body.startswith("{") or body.startswith("["):
        obj = json.loads(body)
        found = []

        def walk(o):
            if isinstance(o, list) and o and all(isinstance(x, dict) for x in o):
                found.append(o)
            if isinstance(o, dict):
                for v in o.values():
                    walk(v)
            elif isinstance(o, list):
                for v in o:
                    walk(v)
        walk(obj)
        # 가장 긴 목록 = 자료 목록. 한 건이면 dict 로 오는 경우도 있음
        if found:
            return max(found, key=len), obj
        single = []

        def walk2(o):
            if isinstance(o, dict):
                if any(re.search(r"(?i)nmpr|ppltn|인구", str(k)) for k in o):
                    single.append(o)
                for v in o.values():
                    walk2(v)
        walk2(obj)
        return single, obj
    root = ET.fromstring(body)
    rows = []
    for it in root.iter("item"):
        rows.append({c.tag: (c.text or "").strip() for c in it})
    return rows, {"xml_root": root.tag, "resultMsg": (root.findtext(".//resultMsg") or root.findtext(".//returnAuthMsg") or "")}


def num(v):
    try:
        return int(float(str(v).replace(",", "").strip()))
    except Exception:
        return None


def pick(item):
    """한 줄에서 지역코드(10자리), 이름, 총인구, 세대수 찾기"""
    code = name = pop = hh = None
    for k, v in item.items():
        s = str(v).strip()
        lk = str(k).lower()
        if code is None and re.fullmatch(r"\d{10}", s) and ("cd" in lk or "code" in lk or "코드" in lk):
            code = s
        if pop is None and (re.search(r"tot.*(nmpr|ppltn|pop)", lk) or lk in ("totnmprcnt", "총인구수")):
            pop = num(v)
        if hh is None and (re.search(r"(hh|hshld|세대)(cnt|수)?$", lk) or lk in ("hhcnt", "세대수")) and "nmpr" not in lk:
            hh = num(v)
        if name is None and re.search(r"(sgg|signgu|시군구).*(nm|명)", lk):
            name = s
    if code is None:
        for v in item.values():
            s = str(v).strip()
            if re.fullmatch(r"\d{10}", s):
                code = s
                break
    return code, name, pop, hh


def call(url, k, stdg, ym, lv, page=1, reg=True):
    q = {"stdgCd": stdg, "srchFrYm": ym, "srchToYm": ym, "lv": lv, "type": "JSON", "numOfRows": str(ROWS), "pageNo": str(page)}
    if reg:
        q["regSeCd"] = "1"
    body = http(url + "?serviceKey=" + k + "&" + urllib.parse.urlencode(q))
    low = body[:600]
    m = re.search(r"(SERVICE_KEY_IS_NOT_REGISTERED_ERROR|NO_OPENAPI_SERVICE_ERROR|INVALID_REQUEST_PARAMETER_ERROR|LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR|UNREGISTERED_IP_ERROR|SERVICE ERROR|returnAuthMsg>[^<]+)", low)
    if m:
        raise ApiError(m.group(1) + " · " + re.sub(r"\s+", " ", low)[:250])
    rows, _ = items_of(body)
    return rows, body


def probe(k, ym):
    """강남구 하나로 주소·조회 방식을 차례로 시험 → (url, lv, reg) 또는 None. 시험 기록을 함께 돌려줌"""
    log = []
    for op in OPS:
        url = BASE + ("/" + op if op else "")
        for lv in LVS:
            for reg in (True, False):
                try:
                    rows, body = call(url, k, "1168000000", ym, lv, reg=reg)
                    ok = [r for r in rows if pick(r)[2] is not None]
                    log.append({"url": url, "lv": lv, "regSeCd": reg, "rows": len(rows), "usable": len(ok), "head": re.sub(r"\s+", " ", body)[:160]})
                    if ok:
                        return (url, lv, reg), log
                except Exception as e:  # noqa: BLE001
                    msg = str(e)
                    log.append({"url": url, "lv": lv, "regSeCd": reg, "error": msg[:260]})
                    if "NO_OPENAPI_SERVICE_ERROR" in msg or "HTTP 404" in msg:
                        break                          # 이 주소는 없음 → 다음 주소
                    if "SERVICE_KEY_IS_NOT_REGISTERED" in msg or "HTTP 401" in msg or "HTTP 403" in msg:
                        return None, log               # 키 문제 → 더 해 봐야 소용없음
                time.sleep(DELAY_SEC)
    return None, log


def fetch_sgg(way, k, c5, ym):
    """시군구 하나의 인구·세대수 (lv 3 이면 읍면동을 합침)"""
    url, lv, reg = way
    total_p = total_h = 0
    name = ""
    got = False
    for page in range(1, 30):
        rows, _ = call(url, k, c5 + "00000", ym, lv, page, reg)
        for it in rows:
            code, nm, p, h = pick(it)
            if p is None:
                continue
            if lv in ("2", "6"):
                if code and code[:5] != c5:
                    continue
                return {"n": nm or "", "pop": p, "hh": h}
            total_p += p
            total_h += h or 0
            name = name or nm or ""
            got = True
        if len(rows) < ROWS:
            break
        time.sleep(DELAY_SEC)
    return {"n": name, "pop": total_p, "hh": total_h} if got else None



# ───────── ① 인구 ─────────
def dong_name(item):
    for k, v in item.items():
        lk = str(k).lower()
        s = str(v).strip()
        if s and re.search(r"(dong|emd|읍면동|stdg|li)(nm|명)", lk) and not re.search(r"sgg|signgu|ctpv|sido|시도|시군구", lk):
            return s.split()[-1]
    for k, v in item.items():
        s = str(v).strip()
        if re.search(r"(?i)(nm|명)$", str(k)) and re.search(r"(동|읍|면|가|리)$", s):
            return s.split()[-1]
    return ""


def fetch_dong(way, k, c5, ym):
    url, _, reg = way
    out = {}
    for page in range(1, 40):
        rows, _ = call(url, k, c5 + "00000", ym, "3", page, reg)
        for it in rows:
            code, _, p, h = pick(it)
            if p is None:
                continue
            if code and code[:5] != c5:
                continue
            nm = dong_name(it)
            if not nm:
                continue
            o = out.setdefault(nm, [0, 0])
            o[0] += p
            o[1] += h or 0
        if len(rows) < ROWS:
            break
        time.sleep(DELAY_SEC)
    return sorted([[n, v[0], v[1]] for n, v in out.items()], key=lambda x: -x[1])


SIDO_PREFIXES = ["11", "26", "27", "28", "29", "30", "31", "36", "41", "42", "43", "44", "45", "46", "47", "48", "50", "51", "52"]
WORKERS = 4


def retry(fn, *a):
    """느린 응답은 한 번 더"""
    try:
        return fn(*a)
    except Exception:  # noqa: BLE001
        time.sleep(1.5)
        return fn(*a)


def sido_month(way, k, prefix, ym):
    """시도 하나의 모든 시군구 인구·세대 (한 번에) → {5자리코드: [인구, 세대]}"""
    url, _, reg = way
    out = {}
    for page in range(1, 6):
        rows, _ = call(url, k, prefix + "00000000", ym, "2", page, reg)
        for it in rows:
            code, _, p, h = pick(it)
            if p is None or not code or code[5:] != "00000":
                continue
            out[code[:5]] = [p, h or 0]
        if len(rows) < ROWS:
            break
    return out


def run_population(k, status):
    global TIMEOUT_SEC
    from concurrent.futures import ThreadPoolExecutor
    TIMEOUT_SEC = 40
    regions = read_json(os.path.join(DATA, "regions.json"), [])
    codes = sorted({r[0] for r in regions})
    names = {r[0]: r[2] for r in regions}
    cur = read_json(POP, {"byCode": {}})
    by = cur.get("byCode", {})
    for c5 in codes:
        by.setdefault(c5, {"n": names.get(c5, ""), "s": {}, "dong": [], "dongYm": ""})
    latest = ym_add(now().strftime("%Y%m"), -1)
    way, log = probe(k, latest)
    if not way:
        latest = ym_add(latest, -1)
        way, log = probe(k, latest)
    if not way:
        status["population"] = {"ok": False, "why": "인구 API에 연결하지 못했어요. 공공데이터포털에서 '행정안전부_법정동별(행정동 통반단위) 주민등록 인구 및 세대현황' 활용신청과 DATA_GO_KR_KEY 를 확인하세요.", "tests": log[:8]}
        return
    last_year = int(latest[:4]) - (0 if latest[4:] == "12" else 1)
    yms = [f"{y}12" for y in range(last_year - YEARS + 1, last_year + 1)]
    if latest not in yms:
        yms.append(latest)
    fails, done = [], 0

    # ① 시도 단위로 한 번에 (시도 19곳 × 11개 달)
    jobs = [(p, ym) for ym in yms for p in SIDO_PREFIXES
            if any(c5.startswith(p) and ym not in by[c5]["s"] for c5 in codes)]

    def job(pym):
        p, ym = pym
        try:
            return p, ym, retry(sido_month, way, k, p, ym), None
        except Exception as ex:  # noqa: BLE001
            return p, ym, {}, str(ex)[:60]

    with ThreadPoolExecutor(WORKERS) as ex:
        for p, ym, got, err in ex.map(job, jobs):
            if err:
                fails.append(f"{p} {ym}: {err}")
            for c5, v in got.items():
                if c5 in by and ym not in by[c5]["s"]:
                    by[c5]["s"][ym] = v
                    done += 1
    print(f"인구(시도 단위): {done}개 받음, {time.time() - T0:.0f}초")

    # ② 시도 단위에서 빠진 곳만 시군구 하나씩
    left = [(c5, ym) for c5 in codes for ym in yms if ym not in by[c5]["s"]]

    def one(cy):
        c5, ym = cy
        if out_of_time():
            return c5, ym, None, "시간 부족"
        try:
            return c5, ym, retry(fetch_sgg, way, k, c5, ym), None
        except Exception as ex:  # noqa: BLE001
            return c5, ym, None, str(ex)[:60]

    if left and len(left) < 600:
        with ThreadPoolExecutor(WORKERS) as ex:
            for c5, ym, v, err in ex.map(one, left):
                if v:
                    by[c5]["s"][ym] = [v["pop"], v["hh"]]
                    done += 1
                elif err:
                    fails.append(f"{c5} {ym}: {err}")

    # ③ 최신 달 법정동별 인구
    need_dong = [c5 for c5 in codes if by[c5].get("dongYm") != latest]

    def dong(c5):
        if out_of_time():
            return c5, None, "시간 부족"
        try:
            return c5, retry(fetch_dong, way, k, c5, latest), None
        except Exception as ex:  # noqa: BLE001
            return c5, None, str(ex)[:60]

    with ThreadPoolExecutor(WORKERS) as ex:
        for c5, d, err in ex.map(dong, need_dong):
            if d:
                by[c5]["dong"], by[c5]["dongYm"] = d, latest
            elif err and err != "시간 부족":
                fails.append(f"{c5} 동: {err}")

    keep = set(yms)
    for e in by.values():
        e["s"] = {ym: v for ym, v in sorted(e["s"].items()) if ym in keep}
    missing = sum(1 for c5 in codes for ym in yms if ym not in by[c5]["s"])
    no_dong = sum(1 for c5 in codes if by[c5].get("dongYm") != latest)
    write_json(POP, {"updated": now().strftime("%Y-%m-%d %H:%M"), "latest": latest, "yms": yms,
                     "source": "행정안전부 법정동별 주민등록 인구 및 세대현황", "byCode": by})
    status["population"] = {"ok": True, "latest": latest, "newValues": done, "missing": missing, "noDong": no_dong,
                            "fails": fails[:30], "continueNextRun": missing > 0 or no_dong > 0}
    print(f"인구: 새로 받은 값 {done}개 · 아직 못 받은 값 {missing}개 · 동별 자료 없는 곳 {no_dong}곳 · {time.time() - T0:.0f}초")


# ───────── ② 종합병원 ─────────
HOSP_URL = "https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList"


def run_hospitals(k, status):
    items, errs = [], []
    for cl, kind in (("01", "상급"), ("11", "종합")):
        for page in range(1, 20):
            url = HOSP_URL + "?serviceKey=" + k + "&" + urllib.parse.urlencode({"pageNo": page, "numOfRows": 100, "clCd": cl, "_type": "json"})
            try:
                body = http(url)
            except Exception as ex:  # noqa: BLE001
                errs.append(str(ex)[:200]); break
            if "SERVICE_KEY" in body[:500] or "returnAuthMsg" in body[:500]:
                errs.append(re.sub(r"\s+", " ", body)[:200]); break
            rows, _ = items_of(body)
            for r in rows:
                try:
                    lat, lng = float(r.get("YPos") or 0), float(r.get("XPos") or 0)
                except ValueError:
                    continue
                if not lat or not lng:
                    continue
                items.append([r.get("yadmNm", ""), kind, round(lat, 6), round(lng, 6), r.get("addr", ""), r.get("sidoCdNm", ""), r.get("sgguCdNm", "")])
            if len(rows) < 100:
                break
            time.sleep(DELAY_SEC)
    if items:
        write_json(HOSP, {"updated": now().strftime("%Y-%m-%d %H:%M"), "source": "건강보험심사평가원 병원정보서비스", "items": items})
        status["hospitals"] = {"ok": True, "count": len(items)}
        print(f"종합병원: {len(items)}곳")
    else:
        status["hospitals"] = {"ok": False, "why": "병원 자료를 받지 못했어요. 공공데이터포털에서 '건강보험심사평가원_병원정보서비스' 활용신청을 확인하세요.", "errors": errs[:3]}
        print("종합병원: 실패", errs[:1])


def main():
    k = key()
    status = {"at": now().strftime("%Y-%m-%d %H:%M")}
    if not k:
        status["stop"] = "GitHub Secrets 에 DATA_GO_KR_KEY(공공데이터포털 인증키)가 없어요."
        write_json(STATUS, status, indent=1)
        print(status["stop"])
        return 1
    try:
        run_population(k, status)
    except Exception as ex:  # noqa: BLE001
        status["population"] = {"ok": False, "why": str(ex)[:200]}
    try:
        run_hospitals(k, status)
    except Exception as ex:  # noqa: BLE001
        status["hospitals"] = {"ok": False, "why": str(ex)[:200]}
    write_json(STATUS, status, indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
