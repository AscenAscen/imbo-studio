#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
임보 스튜디오 — 입지 자료 자동 수집 (매달 3일 새벽 + 빠진 게 있으면 매주)

  ① 인구·세대수: 시군구별 최근 10년(매년 12월) + 최신 달, 그리고 최신 달 법정동별
       · 2022년 10월부터: 행정안전부 법정동별 주민등록 인구 및 세대현황 (공공데이터포털)
       · 그 앞(2016~2021): 통계청 KOSIS — GitHub Secrets 에 KOSIS_API_KEY 가 있을 때만
       · 번호가 바뀐 곳(광주·전남, 강원, 전북, 군위)은 옛 번호로도 찾고, 나뉜 곳(화성·인천·부천)은 옛 구의 동별 인구를 새 구로 모음
       · 새 값을 못 받으면 예전 값을 그대로 둠 (지우지 않음)
  ② 연령대별 인구: 행정안전부 성별·연령별 주민등록 인구수 (공공데이터포털 — 활용신청을 따로 해야 함, 무료·자동 승인)
  ③ 종합병원: 상급종합병원·종합병원 위치 (건강보험심사평가원)
  ④ 끝나면 직장 자료(국민연금 큰 사업장)를 받는 jobs.py 를 이어서 실행

  · 인증키: GitHub Secrets 의 DATA_GO_KR_KEY (공공데이터포털 일반 인증키), KOSIS_API_KEY (선택)
  결과: data/population.json · data/age.json · data/hospitals.json · data/data_status.json
"""
import datetime as dt
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

POP_API = "https://apis.data.go.kr/1741000/stdgPpltnHhStus/selectStdgPpltnHhStus"
AGE_API = "https://apis.data.go.kr/1741000/stdgSexdAgePpltn/selectStdgSexdAgePpltn"
HOSP_API = "https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList"
KOSIS_API = "https://kosis.kr/openapi/Param/statisticsParameterData.do"
KOSIS_TABLES = {"pop": ("DT_1B040A3", "총인구"), "hh": ("DT_1B040B3", "세대수")}
FIRST_YM = "202210"         # 공공데이터포털 인구 API 는 이보다 앞 달을 주지 않음
YEARS = 10
ROWS = 100
WORKERS = 4
DELAY_SEC = 0.15
TIME_BUDGET = 40 * 60       # 한 번 실행에서 쓰는 최대 시간 (초)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
KST = dt.timezone(dt.timedelta(hours=9))
T0 = time.time()

# 번호만 바뀐 곳: 옛 번호 → 지금 번호 (강원 42 → 51, 전북 45 → 52 는 뒤 세 자리가 같아서 old_to_new 에서 처리)
RENUM = {"28170": "28177", "47720": "27720",
         "29110": "12210", "29140": "12240", "29155": "12270", "29170": "12300", "29200": "12330",
         "46110": "12110", "46130": "12130", "46150": "12150", "46170": "12170", "46230": "12190", "46710": "12710", "46720": "12720", "46730": "12730",
         "46770": "12740", "46780": "12750", "46790": "12760", "46800": "12770", "46810": "12780", "46820": "12790", "46830": "12800", "46840": "12810",
         "46860": "12820", "46870": "12830", "46880": "12840", "46890": "12850", "46900": "12860", "46910": "12870"}
# 나뉜 곳: 옛 번호 → 새 구들. 옛 구의 동별 인구를, 지금 동 목록을 보고 새 구로 모음
SPLIT = {"41590": ["41591", "41593", "41595", "41597"], "41190": ["41192", "41194", "41196"],
         "28110": ["28125", "28155"], "28140": ["28125"], "28260": ["28275", "28290"]}
SPLIT_NEW = {c for v in SPLIT.values() for c in v}


def path(name):
    return os.path.join(DATA, name)


def now():
    return dt.datetime.now(KST)


def stamp():
    return now().strftime("%Y-%m-%d %H:%M")


def read_json(p, default):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return default


def hide(text):
    """저장하는 파일과 화면에 인증키가 섞여 나가지 않게 가림 (저장소가 공개라서)"""
    for name in ("DATA_GO_KR_KEY", "KOSIS_API_KEY"):
        k = (os.environ.get(name) or "").strip()
        for x in {k, urllib.parse.quote(k, safe=""), urllib.parse.unquote(k)}:
            if len(x) > 5:
                text = text.replace(x, "***")
    return text


def write_json(p, obj, indent=None):
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(hide(json.dumps(obj, ensure_ascii=False, indent=indent, separators=None if indent else (",", ":"))))
    os.replace(tmp, p)


def data_key():
    k = (os.environ.get("DATA_GO_KR_KEY") or "").strip()
    return k if "%" in k else urllib.parse.quote(k, safe="")


def ym_add(ym, d):
    y, m = divmod(int(ym[:4]) * 12 + int(ym[4:]) - 1 + d, 12)
    return f"{y}{m + 1:02d}"


def out_of_time():
    return time.time() - T0 > TIME_BUDGET


def old_to_new(c):
    if c in RENUM:
        return RENUM[c]
    if c.startswith("42"):
        return "51" + c[2:]
    if c.startswith("45"):
        return "52" + c[2:]
    return c


class ApiError(Exception):
    pass


class KeyError_(ApiError):
    """인증키·활용신청 문제 (다시 해도 소용없음)"""


def http(url, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (imbo-studio)", "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:   # 서버가 보낸 오류 문장을 함께 남김
        body = ""
        try:
            body = e.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001
            pass
        msg = f"HTTP {e.code} · " + re.sub(r"\s+", " ", body)[:200]
        raise (KeyError_ if e.code in (401, 403) else ApiError)(msg)


def retry(fn, *a, tries=3):
    for i in range(tries):
        try:
            return fn(*a)
        except KeyError_:
            raise
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
            time.sleep(2 + 3 * i)


# ───────── 응답 읽기 (JSON 이든 XML 이든 알아서) ─────────
def items_of(body):
    body = body.strip()
    if not body.startswith(("{", "[")):
        root = ET.fromstring(body)
        return [{c.tag: (c.text or "").strip() for c in it} for it in root.iter("item")]
    lists, singles = [], []

    def walk(o):
        if isinstance(o, list):
            if o and all(isinstance(x, dict) for x in o):
                lists.append(o)
            for v in o:
                walk(v)
        elif isinstance(o, dict):
            if any(re.search(r"(?i)nmpr|ppltn|인구|yadmNm", str(k)) for k in o):
                singles.append(o)
            for v in o.values():
                walk(v)
    walk(json.loads(body))
    return max(lists, key=len) if lists else singles[:1]


KEY_ERR = re.compile(r"(SERVICE_KEY_IS_NOT_REGISTERED_ERROR|SERVICE_ACCESS_DENIED_ERROR|NO_OPENAPI_SERVICE_ERROR|UNREGISTERED_IP_ERROR|DEADLINE_HAS_EXPIRED_ERROR)")
API_ERR = re.compile(r"(INVALID_REQUEST_PARAMETER_ERROR|LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR|HTTP_ERROR|SERVICE ERROR|returnAuthMsg>[^<]+)")


def gov(url, k, q, timeout=40):
    body = http(url + "?serviceKey=" + k + "&" + urllib.parse.urlencode(q), timeout)
    head = body[:800]
    m = KEY_ERR.search(head)
    if m:
        raise KeyError_(m.group(1))
    m = API_ERR.search(head)
    if m:
        raise ApiError(m.group(1) + " · " + re.sub(r"\s+", " ", head)[:200])
    return items_of(body)


def num(v):
    try:
        return int(float(str(v).replace(",", "").strip()))
    except Exception:  # noqa: BLE001
        return None


def code_of(item):
    for k, v in item.items():
        s, lk = str(v).strip(), str(k).lower()
        if re.fullmatch(r"\d{10}", s) and ("cd" in lk or "code" in lk or "코드" in lk):
            return s
    for v in item.values():
        if re.fullmatch(r"\d{10}", str(v).strip()):
            return str(v).strip()
    return ""


def pop_of(item):
    pop = hh = None
    for k, v in item.items():
        lk = str(k).lower()
        if pop is None and (re.search(r"tot.*(nmpr|ppltn|pop)", lk) or lk == "총인구수"):
            pop = num(v)
        if hh is None and re.search(r"(hh|hshld|세대)(cnt|수)?$", lk) and "nmpr" not in lk:
            hh = num(v)
    return pop, hh or 0


def dong_name(item):
    for k, v in item.items():
        lk, s = str(k).lower(), str(v).strip()
        if s and re.search(r"(dong|emd|읍면동|stdg|li)(nm|명)", lk) and not re.search(r"sgg|signgu|ctpv|sido|시도|시군구", lk):
            return s.split()[-1]
    for k, v in item.items():
        s = str(v).strip()
        if re.search(r"(?i)(nm|명)$", str(k)) and re.search(r"(동|읍|면|가|리)$", s):
            return s.split()[-1]
    return ""


def query(url, k, stdg, ym, lv, page):
    return gov(url, k, {"stdgCd": stdg, "srchFrYm": ym, "srchToYm": ym, "lv": lv, "regSeCd": "1", "type": "JSON", "numOfRows": str(ROWS), "pageNo": str(page)})


def pages(url, k, stdg, ym, lv, limit=40):
    for page in range(1, limit):
        rows = query(url, k, stdg, ym, lv, page)
        yield from rows
        if len(rows) < ROWS:
            return
        time.sleep(DELAY_SEC)


# ───────── ① 인구·세대수 ─────────
def sido_month(k, prefix, ym):
    """시도 하나의 모든 시군구 → {옛·지금 5자리 번호: [인구, 세대]}"""
    out = {}
    for it in pages(POP_API, k, prefix + "00000000", ym, "2", 8):
        code, (p, h) = code_of(it), pop_of(it)
        if p is not None and code[5:] == "00000":
            out[code[:5]] = [p, h]
    return out


def one_sgg(k, c5, ym):
    for it in pages(POP_API, k, c5 + "00000", ym, "2", 2):
        code, (p, h) = code_of(it), pop_of(it)
        if p is not None and (not code or code[:5] == c5):
            return [p, h]
    return None


def dongs(k, c5, ym):
    """시군구 하나의 법정동별 → [[동, 인구, 세대], …] 많은 순"""
    out = {}
    for it in pages(POP_API, k, c5 + "00000", ym, "3"):
        code, (p, h), nm = code_of(it), pop_of(it), dong_name(it)
        if p is None or not nm or (code and code[:5] != c5):
            continue
        o = out.setdefault(nm, [0, 0])
        o[0] += p
        o[1] += h
    return sorted([[n, v[0], v[1]] for n, v in out.items()], key=lambda x: -x[1])


def par(fn, jobs, fails):
    """여러 개를 나눠 받기. 실패한 것은 fails 에 적고 넘어감"""
    def run(j):
        if out_of_time():
            return j, None, "시간 부족"
        try:
            return j, retry(fn, *j), None
        except Exception as ex:  # noqa: BLE001
            return j, None, str(ex)[:80]
    with ThreadPoolExecutor(WORKERS) as ex:
        for j, v, err in ex.map(run, jobs):
            if err and err != "시간 부족":
                fails.append(" ".join(map(str, j)) + ": " + err)
            yield j, v


def split_month(k, by, ym, fails):
    """나뉜 구의 그달 값 = 옛 구의 동별 인구를 지금 동 목록대로 모은 것"""
    got = 0
    for group in (["41590"], ["41190"], ["28110", "28140", "28260"]):
        kids = sorted({c for g in group for c in SPLIT[g]})
        want = [c for c in kids if c in by and ym not in by[c]["s"]]
        if not want or any(not by[c]["dong"] for c in kids if c in by):
            continue
        parts = {j[0]: v for j, v in par(lambda g, m: dongs(k, g, m), [(g, ym) for g in group], fails)}
        for c in want:
            tot, ok = [0.0, 0.0], True
            for g in group:
                if c not in SPLIT[g]:
                    continue
                rows = parts.get(g)
                if not rows:
                    ok = False
                    break
                where = {}
                for kid in SPLIT[g]:
                    for n, p, _ in by[kid]["dong"]:
                        where.setdefault(n, {})[kid] = max(p, 1)
                sums, lost = {}, [0, 0]
                for n, p, h in rows:
                    w = where.get(n) if len(SPLIT[g]) > 1 else {SPLIT[g][0]: 1}
                    if not w:
                        lost[0] += p
                        lost[1] += h
                        continue
                    t = sum(w.values())
                    for kid, x in w.items():
                        s = sums.setdefault(kid, [0.0, 0.0])
                        s[0] += p * x / t
                        s[1] += h * x / t
                whole = sum(s[0] for s in sums.values())
                if not whole or lost[0] > whole * 0.08:   # 지금 동 목록에 없는 동이 너무 많으면 믿을 수 없음
                    fails.append(f"{g} {ym}: 새 구로 나누지 못함 (모르는 동 {lost[0]}명)")
                    ok = False
                    break
                me = sums.get(c, [0.0, 0.0])
                for i in (0, 1):
                    base = sum(s[i] for s in sums.values()) or 1
                    tot[i] += me[i] + lost[i] * me[i] / base
            if ok and tot[0] > 0:
                by[c]["s"][ym] = [round(tot[0]), round(tot[1])]
                by[c]["from"] = "새로 나뉜 구라 옛 구의 동별 인구를 모아 계산했어요"
                got += 1
    return got


def run_population(k, st, regions):
    codes = [r[0] for r in regions]
    cur = read_json(path("population.json"), {"byCode": {}})
    by = cur.get("byCode", {})
    for r in regions:
        by.setdefault(r[0], {"n": r[2], "s": {}, "dong": [], "dongYm": ""})
    latest, err = "", ""
    for back in (-1, -2):                       # 지난달 자료가 아직이면 그 앞 달
        ym = ym_add(now().strftime("%Y%m"), back)
        try:
            if retry(sido_month, k, "41", ym):
                latest = ym
                break
        except Exception as ex:  # noqa: BLE001
            err = str(ex)[:200]
    if not latest:
        st["population"] = {**(st.get("population") or {}), "ok": bool(cur.get("latest")), "latest": cur.get("latest", ""),
                            "why": "인구 API에서 자료를 받지 못했어요. 공공데이터포털에서 '행정안전부_법정동별(행정동 통반단위) 주민등록 인구 및 세대현황' 활용신청과 DATA_GO_KR_KEY 를 확인하세요. " + err}
        return ""
    ly = int(latest[:4]) - (0 if latest[4:] == "12" else 1)
    yms = [f"{y}12" for y in range(ly - YEARS + 1, ly + 1)] + ([] if latest[4:] == "12" else [latest])
    api_yms = [m for m in yms if m >= FIRST_YM]
    fails, got = [], 0
    lack = lambda ym: [c for c in codes if ym not in by[c]["s"]]  # noqa: E731

    # ① 시도 단위로 한 번에 — 지금 번호로, 그래도 빈 곳은 옛 번호로
    old_of = {}
    for o in list(RENUM) + ["42" + c[2:] for c in codes if c.startswith("51")] + ["45" + c[2:] for c in codes if c.startswith("52")]:
        old_of[old_to_new(o)] = o
    for how in ("new", "old"):
        jobs = sorted({((c if how == "new" else old_of.get(c, ""))[:2], ym) for ym in api_yms for c in lack(ym) if how == "new" or c in old_of})
        for (_, ym), v in par(lambda p, m: sido_month(k, p, m), jobs, fails):
            for c, x in (v or {}).items():
                c = c if c in by else old_to_new(c)
                if c in by and ym not in by[c]["s"]:
                    by[c]["s"][ym] = x
                    got += 1
    # ② 최신 달 동별 (나뉜 구를 모을 때도 쓰므로 먼저)
    new_dong = 0
    for (c, _), d in par(lambda c, m: dongs(k, c, m), [(c, latest) for c in codes if by[c].get("dongYm") != latest], fails):
        if d:
            by[c]["dong"], by[c]["dongYm"] = d, latest
            new_dong += 1
    # ③ 나뉜 구
    for ym in api_yms:
        got += split_month(k, by, ym, fails)
    # ④ 그래도 빠진 곳만 하나씩
    left = [(c, ym) for ym in api_yms for c in lack(ym) if c not in SPLIT_NEW]
    if len(left) < 400:
        for (c, ym), v in par(lambda c, m: one_sgg(k, c, m), left, fails):
            if v:
                by[c]["s"][ym] = v
                got += 1
    # ⑤ 2016~2021: 통계청 KOSIS
    old_yms = [m for m in yms if m < FIRST_YM]
    kos = run_kosis(by, regions, old_yms, fails)
    got += kos.pop("got", 0)

    # 그래프에 쓰는 달만 남기되, 새 값을 못 받은 곳은 가장 최근 값을 그대로 둠 (지우지 않음)
    keep = set(yms)
    for e in by.values():
        last = max(e["s"], default="")
        e["s"] = {ym: v for ym, v in sorted(e["s"].items()) if ym in keep or ym == last}
        if e.get("from") and all(ym in e["s"] for ym in old_yms):
            e.pop("from")
    missing = sum(1 for c in codes for ym in api_yms if ym not in by[c]["s"])
    no_dong = sum(1 for c in codes if by[c].get("dongYm") != latest)
    if got or new_dong or cur.get("latest") != latest:
        write_json(path("population.json"), {"updated": stamp(), "latest": latest, "yms": yms,
                   "source": "행정안전부 주민등록 인구 및 세대현황" + (" · 통계청 KOSIS(2021년까지)" if kos.get("ok") else ""), "byCode": by})
    st["population"] = {"ok": True, "latest": latest, "newValues": got, "missing": missing, "noDong": no_dong, "fails": fails[:30], "kosis": kos}
    print(f"인구: {latest} 기준 · 새로 받은 값 {got} · 못 받은 값 {missing} · 동별 없는 곳 {no_dong} · KOSIS {kos} · {time.time() - T0:.0f}초")
    for f in fails[:10]:
        print("  ·", hide(f))
    return latest


# ───────── 통계청 KOSIS (2016~2021년 12월) ─────────
SIDO2 = {"서울": "서울", "부산": "부산", "대구": "대구", "인천": "인천", "광주": "광주", "대전": "대전", "울산": "울산", "세종": "세종", "경기": "경기", "강원": "강원",
         "충청북": "충북", "충북": "충북", "충청남": "충남", "충남": "충남", "전라북": "전북", "전북": "전북", "전라남": "전남", "전남": "전남", "경상북": "경북", "경북": "경북", "경상남": "경남", "경남": "경남", "제주": "제주"}


def sido_short(nm):
    if nm.startswith("전남광주"):
        return ("광주", "전남")
    return next(((v,) for a, v in SIDO2.items() if nm.startswith(a)), ())


def kosis_rows(key, tbl, ym):
    q = {"method": "getList", "apiKey": key, "orgId": "101", "tblId": tbl, "itmId": "ALL", "objL1": "ALL", "format": "json", "jsonVD": "Y", "prdSe": "M", "startPrdDe": ym, "endPrdDe": ym}
    d = json.loads(http(KOSIS_API + "?" + urllib.parse.urlencode(q), 60))
    if isinstance(d, dict):
        msg = f"{d.get('err', '')} {d.get('errMsg', '')}".strip()
        raise (KeyError_ if str(d.get("err")) in ("10", "11", "12", "13") else ApiError)(msg or "알 수 없는 응답")
    return d


def kosis_match(rows, want, find):
    """행정구역 이름으로 우리 지역 번호를 찾음 (번호 체계가 해마다 달라서). 구가 있는 시는 '시' 줄 다음에 구가 나옴"""
    out, sido, city, lines = {}, {}, {}, []
    for r in rows:
        if want not in str(r.get("ITM_NM", "")):
            continue
        c1, nm = str(r.get("C1", "")).strip(), re.sub(r"\s+", " ", str(r.get("C1_NM", ""))).strip()
        if len(c1) <= 2:
            sido[c1] = sido_short(nm)
        else:
            if nm.endswith("시"):
                city[c1[:4]] = nm
            lines.append((c1, nm, num(r.get("DT"))))
    for c1, nm, v in lines:
        for full in (nm, f"{city.get(c1[:4], '')} {nm}"):
            code = next((find[(s, full)] for s in sido.get(c1[:2], ()) if (s, full) in find), None)
            if code:
                if v:
                    out[code] = v
                break
    return out


def run_kosis(by, regions, yms, fails):
    key = (os.environ.get("KOSIS_API_KEY") or "").strip()
    need = [ym for ym in yms if sum(1 for r in regions if r[0] not in SPLIT_NEW and ym not in by[r[0]]["s"]) > 5]
    years = f"{yms[0][:4]}~{yms[-1][:4]}년" if yms else ""
    if not need:
        return {"ok": True, "years": years or "필요 없음"}
    if not key:
        return {"ok": False, "why": "KOSIS_API_KEY 가 없어서 2021년까지의 인구를 못 받았어요 (넣으면 10년 그래프가 돼요)"}
    find = {}
    for code, sido, sgg, *_ in regions:
        for s in sido_short(sido):
            find[(s, sgg)] = code
    # 옛 이름으로 나오는 곳
    find.update({("인천", "남구"): "28177", ("경북", "군위군"): "27720"})
    got = 0
    for ym in need:
        try:
            pop = kosis_match(retry(kosis_rows, key, KOSIS_TABLES["pop"][0], ym), KOSIS_TABLES["pop"][1], find)
            hh = kosis_match(retry(kosis_rows, key, KOSIS_TABLES["hh"][0], ym), KOSIS_TABLES["hh"][1], find)
        except Exception as ex:  # noqa: BLE001
            fails.append(f"KOSIS {ym}: {str(ex)[:120]}")
            if isinstance(ex, KeyError_):
                return {"ok": False, "got": got, "why": "KOSIS 인증키를 확인해 주세요 (" + str(ex)[:80] + ")"}
            continue
        if len(pop) < 180:                       # 표 모양이 바뀌었거나 이름이 안 맞음 → 섞이지 않게 버림
            fails.append(f"KOSIS {ym}: 지역 이름이 {len(pop)}곳만 맞음")
            continue
        for c, p in pop.items():
            if c not in SPLIT_NEW and ym not in by[c]["s"]:
                by[c]["s"][ym] = [p, hh.get(c)]
                got += 1
        time.sleep(DELAY_SEC)
    left = [ym for ym in need if sum(1 for r in regions if r[0] not in SPLIT_NEW and ym not in by[r[0]]["s"]) > 20]
    return {"ok": not left, "years": years, "got": got, **({"why": "못 받은 해: " + ", ".join(y[:4] for y in left)} if left else {})}


# ───────── ② 연령대별 인구 ─────────
GROUPS = ["0대", "10대", "20대", "30대", "40대", "50대", "60대", "70대", "80대", "90대+"]


def age_of(item):
    """칸 이름 속 나이로 열 살 단위 합계를 만듦 → [10칸] (전체 인구와 맞을 때만)"""
    by = {}
    for k, v in item.items():
        lk = str(k).lower()
        m = re.search(r"(?<!\d)(\d{1,3})", lk)
        if not m or num(v) is None or not re.search(r"age|세", lk):
            continue
        a = int(m.group(1))
        if a > 120:
            continue
        kind = "m" if re.search(r"^male|(?<!fe)male|남", lk) else "f" if re.search(r"feml|female|여", lk) else "t"
        by.setdefault(kind, [0] * 10)[min(a // 10, 9)] += num(v)
    total, _ = pop_of(item)
    cand = [by["t"]] if "t" in by else []
    if "m" in by and "f" in by:
        cand.append([a + b for a, b in zip(by["m"], by["f"])])
    for c in cand:
        if sum(c) and (not total or abs(sum(c) - total) <= total * 0.02):
            return c
    return None


def age_sido(k, prefix, ym):
    out, sample = {}, None
    for it in pages(AGE_API, k, prefix + "00000000", ym, "2", 8):
        code = code_of(it)
        if code[5:] != "00000":
            continue
        a = age_of(it)
        sample = sample or sorted(it)[:40]
        if a:
            out[code[:5]] = a
    if sample and not out:
        raise ApiError("칸 이름이 예상과 달라요: " + ", ".join(map(str, sample))[:300])
    return out


def run_age(k, st, regions, latest):
    cur = read_json(path("age.json"), {})
    codes = {r[0] for r in regions}
    if cur.get("ym") == latest and len(cur.get("byCode", {})) >= len(codes) - 3 and not cur.get("old"):
        st["age"] = {"ok": True, "ym": latest}
        return
    try:
        first = retry(age_sido, k, "41", latest)
    except KeyError_ as ex:
        st["age"] = {"ok": bool(cur.get("ym")), "ym": cur.get("ym", ""), "why": "활용신청이 필요해요: 공공데이터포털에서 '행정안전부_법정동별(행정동 통반단위) 성별 연령별 주민등록 인구수' 신청 (무료·자동 승인, 새 신청은 한두 시간 뒤부터 돼요) · " + str(ex)[:80]}
        print("연령대: 활용신청 필요", hide(str(ex)))
        return
    except Exception as ex:  # noqa: BLE001
        st["age"] = {"ok": bool(cur.get("ym")), "ym": cur.get("ym", ""), "why": "연령대 자료를 받지 못했어요: " + str(ex)[:300]}
        print("연령대: 실패", hide(str(ex)))
        return
    by, fails = dict(first), []
    for _, v in par(lambda p, m: age_sido(k, p, m), [(p, latest) for p in sorted({c[:2] for c in codes} | {"36"}) if p != "41"], fails):
        by.update(v or {})
    mine = {c: a for c, a in by.items() if c in codes}
    if len(mine) < 200:
        st["age"] = {"ok": bool(cur.get("ym")), "ym": cur.get("ym", ""), "why": f"{len(mine)}곳만 받아서 저장하지 않았어요", "fails": fails[:10]}
        return
    nation = [sum(a[i] for a in list(mine.values()) + ([by["36110"]] if "36110" in by else [])) for i in range(10)]
    old = {c: a for c, a in cur.get("byCode", {}).items() if c in codes and c not in mine}      # 이번에 못 받은 곳은 예전 값을 그대로 두고 다음에 다시
    write_json(path("age.json"), {"ym": latest, "updated": stamp(), "source": "행정안전부 성별·연령별 주민등록 인구수", "groups": GROUPS, "nation": nation,
                                  **({"old": sorted(old)} if old else {}), "byCode": dict(sorted({**old, **mine}.items()))})
    st["age"] = {"ok": True, "ym": latest, "count": len(mine), "left": len(codes) - len(mine), **({"fails": fails[:10]} if fails else {})}
    print(f"연령대: {latest} · {len(mine)}곳")


# ───────── ③ 종합병원 ─────────
def hosp_page(k, cl, page):
    return gov(HOSP_API, k, {"pageNo": page, "numOfRows": 100, "clCd": cl, "_type": "json"}, 90)


def run_hospitals(k, st):
    old = read_json(path("hospitals.json"), {})
    have = len(old.get("items", []))
    if have and str(old.get("updated", ""))[:7] == now().strftime("%Y-%m"):
        st["hospitals"] = {"ok": True, "count": have}
        return
    items, err = [], ""
    for cl, kind in (("01", "상급"), ("11", "종합")):
        for page in range(1, 20):
            try:
                rows = retry(hosp_page, k, cl, page)
            except Exception as ex:  # noqa: BLE001
                err = str(ex)[:200]
                break
            for r in rows:
                try:
                    lat, lng = float(r.get("YPos") or 0), float(r.get("XPos") or 0)
                except ValueError:
                    continue
                if lat and lng:
                    items.append([r.get("yadmNm", ""), kind, round(lat, 6), round(lng, 6), r.get("addr", ""), r.get("sidoCdNm", ""), r.get("sgguCdNm", "")])
            if len(rows) < 100:
                break
            time.sleep(DELAY_SEC)
    if items and not err and len(items) >= have * 0.7:
        write_json(path("hospitals.json"), {"updated": stamp(), "source": "건강보험심사평가원 병원정보서비스", "items": items})
        st["hospitals"] = {"ok": True, "count": len(items)}
    else:
        why = err or f"{len(items)}곳만 받음"
        if "SERVICE_KEY" in why or "HTTP 403" in why or "HTTP 401" in why:
            why = "공공데이터포털에서 '건강보험심사평가원_병원정보서비스' 활용신청을 확인하세요 · " + why
        st["hospitals"] = {"ok": have > 0, "count": have, "why": "병원 자료를 받지 못했어요 (다음 주에 다시 받아요) · " + why}
    print("종합병원:", hide(str(st["hospitals"])))


def all_done(st, latest_want):
    """매주 확인할 때: 빠진 것이 없으면 아무것도 안 함"""
    p, a, h = st.get("population") or {}, st.get("age") or {}, st.get("hospitals") or {}
    kos = p.get("kosis") or {}
    return p.get("ok") and p.get("latest") == latest_want and not p.get("missing") and not p.get("noDong") and not p.get("why") \
        and (kos.get("ok") or not (os.environ.get("KOSIS_API_KEY") or "").strip()) and a.get("ok") and a.get("ym") == latest_want and (a.get("left") or 0) <= 3 and h.get("ok") and not h.get("why")


def main():
    k = data_key()
    st = read_json(path("data_status.json"), {})
    want = ym_add(now().strftime("%Y%m"), -1)
    if os.environ.get("RUN_KIND") == "schedule" and all_done(st, want):
        print("빠진 자료가 없어요. 그대로 둡니다.")
        return 0
    st = {"at": stamp(), **{x: st[x] for x in ("population", "age", "hospitals", "jobs") if x in st}}
    if not k:
        st["stop"] = "GitHub Secrets 에 DATA_GO_KR_KEY(공공데이터포털 인증키)가 없어요."
        write_json(path("data_status.json"), st, indent=1)
        print(st["stop"])
        return 1
    regions = read_json(path("regions.json"), [])
    latest = ""
    for name, job in (("population", lambda: run_population(k, st, regions)), ("age", lambda: run_age(k, st, regions, latest or want)), ("hospitals", lambda: run_hospitals(k, st))):
        try:
            r = job()
            latest = r if name == "population" and r else latest
        except Exception as ex:  # noqa: BLE001
            st[name] = {**(st.get(name) or {}), "why": f"{type(ex).__name__}: {str(ex)[:200]}"}
            print(name, "오류:", hide(str(ex)))
    write_json(path("data_status.json"), st, indent=1)
    return 0


def run_jobs():
    """직장 자료 — 앞의 인구·병원이 실패해도 따로 받음"""
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "jobs.py")
    try:
        if os.path.exists(p):
            subprocess.run([sys.executable, p], timeout=12 * 60, check=False)
    except Exception as ex:  # noqa: BLE001
        print("직장 오류:", str(ex)[:200])


if __name__ == "__main__":
    code = 1
    try:
        code = main()
    finally:
        sys.stdout.flush()
        run_jobs()
    sys.exit(code)
