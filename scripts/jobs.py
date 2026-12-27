#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
임보 스튜디오 — 직장 자료 자동 수집 (큰 사업장 목록)

  · 자료: 공공데이터포털 '국민연금공단_국민연금 가입 사업장 내역' 파일 (달마다 새로 나옴 · 무료 · 로그인과 인증키 필요 없음)
  · locdata.py 가 끝나면 이어서 실행됨. 새 파일이 나왔을 때만 내려받음
  · 시군구마다 직원(가입자)이 많은 30곳의 이름·직원 수·추정 월급·업종·동네만 저장 (사업자등록번호는 저장하지 않음)
  · 추정 월급 = 그달 보험료 ÷ 직원 수 ÷ 보험료율. 보험료에 상한이 있어서 월급이 높은 회사는 실제보다 낮게 나옴
  결과: data/jobs.json, data/data_status.json 의 "jobs" 칸
"""
import csv
import heapq
import http.cookiejar
import io
import json
import os
import re
import sys
import tempfile
import urllib.parse
import urllib.request
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from locdata import SPLIT, old_to_new, path, read_json, stamp, write_json  # noqa: E402

PK = "15083277"
SITE = "https://www.data.go.kr"
PAGE = f"{SITE}/data/{PK}/fileData.do"
SOURCE = "국민연금공단 가입 사업장 내역"
TOP = 30
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36", "Accept-Language": "ko-KR,ko;q=0.9"}
CAPS = [("202607", 659), ("202507", 637)]      # 보험료를 매기는 월 소득 상한(만원), 해마다 7월에 바뀜

opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def fetch(url, timeout=60, referer=PAGE):
    return opener.open(urllib.request.Request(url, headers={**UA, "Referer": referer}), timeout=timeout)


def rate_of(ym):
    """국민연금 보험료율: 2025년까지 9%, 2026년부터 해마다 0.5%p 올라 2033년 13%"""
    y = int(ym[:4])
    return 0.09 if y <= 2025 else min(0.13, round(0.09 + 0.005 * (y - 2025), 4))


def cap_of(ym):
    return next((v for since, v in CAPS if since <= ym < str(int(since[:4]) + 1) + since[4:]), None)


def newest():
    """가장 새 파일의 번호(uddi)"""
    html = fetch(PAGE).read().decode("utf-8", "replace")
    m = re.search(r"fn_fileDataDown\(\s*'" + PK + r"'\s*,\s*'(uddi:[^']+)'", html) or re.search(r"(uddi:[0-9a-fA-F\-]{20,}(?:_\d+)?)", html)
    if not m:
        raise RuntimeError("공공데이터포털 페이지에서 파일 번호를 찾지 못했어요 (페이지 모양이 바뀐 것 같아요)")
    return m.group(1)


def download(detail, to):
    q = urllib.parse.urlencode({"publicDataPk": PK, "publicDataDetailPk": detail})
    info = json.loads(fetch(f"{SITE}/tcs/dss/selectFileDataDownload.do?{q}").read().decode("utf-8", "replace"))
    src = info if info.get("atchFileId") else next((v for v in info.values() if isinstance(v, dict) and v.get("atchFileId")), {})
    if not src.get("atchFileId"):
        raise RuntimeError("내려받을 파일 정보를 받지 못했어요: " + str(info)[:150])
    q = urllib.parse.urlencode({"atchFileId": src["atchFileId"], "fileDetailSn": src.get("fileDetailSn") or 1})
    size = 0
    with fetch(f"{SITE}/cmm/cmm/fileDownload.do?{q}", 180) as r, open(to, "wb") as f:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b)
            size += len(b)
    if size < 1_000_000:
        raise RuntimeError(f"내려받은 파일이 너무 작아요 ({size}바이트)")
    return size


def open_text(p):
    """압축이면 풀고, 글자 방식(UTF-8/CP949)을 알아내서 엶"""
    raw = open(p, "rb")
    if raw.read(2) == b"PK":
        z = zipfile.ZipFile(p)
        raw = z.open(next(n for n in z.namelist() if n.lower().endswith(".csv")))
    else:
        raw.seek(0)
    buf = io.BufferedReader(raw, 1 << 20)
    head = buf.peek(1 << 16)[:60000]
    try:
        head[:len(head) - 4].decode("utf-8-sig") if len(head) > 8 else None
        enc = "utf-8-sig"
    except UnicodeDecodeError as e:
        enc = "utf-8-sig" if e.start > len(head) - 12 else "cp949"
    return io.TextIOWrapper(buf, encoding=enc, errors="replace", newline="")


def columns(header):
    h = [re.sub(r"[\s_]", "", x).replace("\ufeff", "") for x in header]

    def find(*names):
        for n in names:
            for i, x in enumerate(h):
                if x.startswith(n):
                    return i
        return -1
    c = {"ym": find("자료생성년월"), "name": find("사업장명"), "state": find("사업장가입상태코드", "가입상태"), "addr": find("사업장지번상세주소"), "road": find("사업장도로명상세주소"),
         "code": find("고객법정동주소코드", "법정동주소코드"), "si": find("법정동주소광역시도코드"), "gu": find("법정동주소광역시시군구코드"), "biz": find("사업장업종코드명", "업종코드명"),
         "n": find("가입자수"), "pay": find("당월고지금액")}
    lack = [k for k in ("name", "addr", "n", "pay") if c[k] < 0] + (["code"] if c["code"] < 0 and c["gu"] < 0 else [])
    if lack:
        raise RuntimeError("파일의 칸 이름이 바뀌었어요: " + ", ".join(header)[:200])
    return c


def num(s):
    s = re.sub(r"[^\d]", "", s or "")
    return int(s) if s else 0


def town(addr):
    """주소에서 동네 이름 (○○동 · ○○읍 · ○○면 · ○○가)"""
    t = (addr or "").split()
    return next((x for x in t[2:] if re.search(r"[가-힣0-9](동|읍|면|가)$", x)), t[-1] if len(t) > 2 else "")


def splitter(by):
    """나뉜 구: (옛 번호, 동 이름) → 새 구. 지금 인구 자료의 동 목록으로 찾음"""
    m = {}
    for old, kids in SPLIT.items():
        for c in kids:
            for n, p, _ in (by.get(c) or {}).get("dong", []):
                k = (old, n)
                if k not in m or p > m[k][1]:
                    m[k] = (c, p)
    return lambda c, dong: m.get((c, dong), (kids_of(c), 0))[0]


def kids_of(c):
    return SPLIT[c][0] if len(SPLIT.get(c, [])) == 1 else ""


def summarize(f, codes, by):
    rd = csv.reader(f)
    c = columns(next(rd))
    pick = splitter(by)
    out, ym, lost, seen = {}, "", 0, 0
    for i, r in enumerate(rd):
        if len(r) < 5 or max(c.values()) >= len(r):
            continue
        ym = ym or re.sub(r"\D", "", r[c["ym"]])[:6] if c["ym"] >= 0 else ym
        n = num(r[c["n"]])
        if n < 3 or (c["state"] >= 0 and r[c["state"]].strip().startswith("2")):   # 탈퇴한 곳 빼기
            continue
        seen += 1
        full = num(r[c["code"]]) if c["code"] >= 0 else 0
        code = str(full)[:5] if full >= 10 ** 9 else (f"{num(r[c['si']]):02d}{num(r[c['gu']]):03d}" if c["gu"] >= 0 and c["si"] >= 0 else "")
        dong = town(r[c["addr"]]) or town(r[c["road"]] if c["road"] >= 0 else "")
        code = old_to_new(code)
        if code in SPLIT:
            code = pick(code, dong)
        if code not in codes:
            lost += 1
            continue
        o = out.setdefault(code, {"n": 0, "emp": 0, "pay": 0, "top": []})
        pay = num(r[c["pay"]])
        o["n"] += 1
        o["emp"] += n
        o["pay"] += pay
        item = (n, -i, pay, re.sub(r"\s+", " ", r[c["name"]]).strip()[:40], re.sub(r"\s+", " ", r[c["biz"]]).strip()[:26] if c["biz"] >= 0 else "", dong)
        (heapq.heappush if len(o["top"]) < TOP else heapq.heappushpop)(o["top"], item)
    return out, ym, seen, lost


def main():
    st = read_json(path("data_status.json"), {})
    cur = read_json(path("jobs.json"), {})

    def done(info):
        st["jobs"] = info
        write_json(path("data_status.json"), st, indent=1)
        print("직장:", info)
    try:
        detail = newest()
        if cur.get("detail") == detail:
            print("직장: 새 파일이 아직 없어요 (" + cur.get("ym", "") + ")")
            if not (st.get("jobs") or {}).get("ok"):
                done({"ok": True, "ym": cur.get("ym", "")})
            return 0
        codes = {r[0] for r in read_json(path("regions.json"), [])}
        by = read_json(path("population.json"), {}).get("byCode", {})
        with tempfile.TemporaryDirectory() as d:
            size = download(detail, os.path.join(d, "f"))
            with open_text(os.path.join(d, "f")) as f:
                out, ym, seen, lost = summarize(f, codes, by)
        if len(out) < 200 or seen < 100_000:
            raise RuntimeError(f"파일 내용이 이상해서 저장하지 않았어요 (지역 {len(out)}곳, 사업장 {seen}곳)")
        rate = rate_of(ym)
        won = lambda pay, n: round(pay / n / rate / 10000) if n and pay else 0  # noqa: E731
        res = {c: {"n": o["n"], "emp": o["emp"], "inc": won(o["pay"], o["emp"]), "top": [[nm, n, won(pay, n), biz, dong] for n, _, pay, nm, biz, dong in sorted(o["top"], reverse=True)]} for c, o in sorted(out.items())}
        write_json(path("jobs.json"), {"ym": ym, "updated": stamp(), "source": SOURCE, "rate": rate, "cap": cap_of(ym), "detail": detail, "byCode": res})
        done({"ok": True, "ym": ym, "count": seen, "lost": lost, "mb": round(size / 1e6)})
    except Exception as ex:  # noqa: BLE001
        done({"ok": bool(cur.get("ym")), "ym": cur.get("ym", ""), "why": f"직장 자료를 받지 못했어요: {type(ex).__name__} {str(ex)[:200]}"})
    return 0


if __name__ == "__main__":
    sys.exit(main())
