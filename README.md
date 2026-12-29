# 임보 스튜디오

강의 노트·호재·입지 자료를 모아 임장보고서(임보)를 쓰고 PPT로 내보내는 개인용 웹앱입니다.
GitHub Pages 로 열리고, 자료는 Firebase(단지 아틀라스와 같은 프로젝트)에 저장합니다. 빌드 과정은 없습니다.

## 고칠 때 꼭 지킬 것

- **파일을 고쳐 올리면 `index.html` 의 `v=13` 을 모두 한 번에 올리기** (`v=14`, `v=15` …). 안 바꾸면 브라우저가 예전 파일을 씁니다.
- 새 js 파일을 만들면 `index.html` 의 importmap 목록에도 넣기.
- `data` 폴더의 `population.json` · `age.json` · `hospitals.json` · `jobs.json` · `data_status.json` 은 자동 수집이 고치는 파일이라 **손으로 올리지 않기**.
- 이 저장소는 누구나 볼 수 있으니 인증키·비밀번호를 적지 않기 (키는 GitHub Secrets 에만).

## 파일

| 파일 | 하는 일 |
|---|---|
| `js/app.js` | 로그인 · 탭 · 홈 · 검색 |
| `js/core.js` | 공통 도구: 저장, 창, 쓰던 글 지키기 |
| `js/cards.js` · `js/hojae.js` · `js/excelui.js` | 카드·빠른 메모 / 호재·뉴스 / 엑셀 |
| `js/auto.js` | 입지 탭의 자동 자료 (인구·직장·교통·학군·환경·공급) |
| `js/report.js` · `js/reportui.js` · `js/ppt.js` | 임보 자료 / 임보 화면 / PPT 만들기 |
| `js/settings.js` · `js/backup.js` | 설정·휴지통 / 백업 |
| `js/atlas.js` | 단지 아틀라스에서 가져오기 (이 기기에 저장된 자료를 먼저 보여 주고, 새 자료는 뒤에서 확인) |
| `js/regions.js` · `js/excel.js` · `js/search.js` · `js/kakao.js` · `js/jobfile.js` · `js/localdb.js` | 지역 이름·번호 / 엑셀 읽기 / 검색 / 카카오맵 / 국민연금 파일 읽기 / 이 PC에만 두는 그림 |
| `scripts/locdata.py` → `scripts/jobs.py` | 인구·연령대·종합병원 → 큰 사업장 자동 수집 |
| `scripts/news.py` | 호재 뉴스 자동 수집 |

학군·공급·인구 이동은 `apt-data` 저장소의 자료를 읽습니다.

## 저장되는 곳 (Firestore)

`imbo_cards` 카드 · `imbo_xrows` 엑셀 줄 · `imbo_reports` 임보 · `imbo_news` 기사 · `imbo_settings` 설정 · `imbo_backups` 7일 보관본 · `imbo_config` 허용 목록.
`users/{내 계정}/autosync` 는 단지 아틀라스의 것입니다. 자료는 읽기만 하고, 카카오 길찾기 하루 사용량(`kakaoUsage`)만 함께 셉니다.
임보에 붙인 그림은 올리지 않고 그 PC의 브라우저에만 있습니다.

## 자동 수집 (GitHub Actions)

| 이름 | 언제 | 필요한 Secrets |
|---|---|---|
| 입지 자료 자동 수집 | 매달 3일 새벽, 빠진 게 있으면 매주 월요일 | `DATA_GO_KR_KEY`, (선택) `KOSIS_API_KEY` |
| 호재 뉴스 자동 수집 | 매일 새벽 | `FIREBASE_SERVICE_ACCOUNT`, (선택) `NAVER_CLIENT_ID` · `NAVER_CLIENT_SECRET` |

받은 결과는 화면의 ⚙ 설정 → 입지 자료 자동 수집에서 볼 수 있습니다.
