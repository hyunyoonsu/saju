# 사주 계산 엔진 (saju_20260730)

생년월일시를 사주팔자로 변환하고, 규칙으로 확정되는 지표(형충회합·공망·십이운성·십이신살·대운)까지 계산하는 만세력 엔진 + 그 결과를 GPT API 로 해석하는 상위 계층 + Next.js 웹앱.

**세 가지 진입 방법이 같은 엔진을 쓴다**

| | 명령 | 용도 |
|---|---|---|
| 웹앱 | `npm run dev` → http://localhost:3000 | 폰에서 열고 링크로 공유 |
| 대화형 CLI | `node saju.js` | 터미널에서 한 건 계산 |
| 라이브러리 | `require('./saju_20260730')` | 다른 코드에 붙일 때 |

웹과 CLI 의 계산 결과가 어긋나지 않는 것은 `test/web-parity-test.js` 가 매번 대조해 보장한다.

**설계 원칙 — 이 프로젝트에서 가장 중요한 규칙**

> 엔진은 **규칙으로 확정되는 값만** 계산한다.
> 신강/신약·용신·성격·직업·길흉 등 **관점이 개입하는 해석은 계산하지 않는다.**
> 엔진 출력을 근거 데이터로 삼아 상위 계층(LLM 등)이 해석한다.

이 선을 넘는 기능 추가 요청이 오면 먼저 이 원칙과 충돌하는지 확인할 것.
그 "상위 계층"이 `llmInterpret.js`(CLI)와 `lib/interpretStream.ts`(웹)다 —
엔진 코드와 섞이지 않게 파일을 갈라 두었고, 해석 지침은 코드가 아니라 `prompts/` 에 있다.

---

## 빠른 시작

```bash
cd saju_20260730

npm install                           # 최초 1회

npm run dev                           # 웹앱 개발 서버 → http://localhost:3000
npm run build && npm start            # 프로덕션 (기본 3000 포트)

node saju.js                          # 대화형 — 질문에 답하면 지표 리포트 + GPT 해석 출력 + 저장
node saju.js --no-save                # 저장 없이 화면 출력만
node saju.js --no-llm                 # 지표만, 해석 건너뜀 (= 외부 전송 없음)
node saju.js --model gpt-5.6-terra    # 다른 OpenAI 모델로 해석

node interpret.js                     # result/ 의 최근 축약본을 재계산 없이 다시 해석
node interpret.js result/홍길동_19900615-1200_20260801-120000.json --save
node interpret.js --help

node output/report.js 1990-06-15 12:00 M     # 인자로 바로 실행 (지표만)
node output/report.js 1990-06-15 12:00 F --lon 129.0756
node output/report.js 2033-11-01 12:00 M --lunar --leap
node output/report.js 1990-06-15 --unknown-time M
node output/report.js 1990-06-15 12:00 M --json   # stdout 은 순수 JSON (jq 파이프 가능)

npm test                              # smoke + relations (API 호출 없음, 무료)
node test/smoke-test.js               # 데이터 로딩 검증
node test/relations-test.js           # 관계 판정·축약 변환 검증 (메인 테스트)
npm run test:llm                      # GPT 해석 레이어 — ⚠ 실제 API 를 호출한다 (비용 발생)
npm run test:parity                   # 웹 ↔ CLI 결과 일치 (서버가 떠 있어야 한다)
```

**의존성**: 계산 엔진은 여전히 아무 의존성도 없다. 웹앱(`next`·`react`·`tailwindcss`)과
GPT 해석(`openai`)에만 패키지가 붙는다 — 처음 받았으면 `npm install` 을 한 번 돌려야 한다.
Node 18+ 권장 (`readline/promises` 사용).

> ⚠ `package.json` 에서 지우면 안 되는 것 두 개
> - `"main": "index.js"` — 없으면 `require('./saju_20260730')` 가 진입점을 못 찾는다.
> - **`"type": "module"` 을 넣지 말 것** — 기존 CommonJS 파일(`core/`·`output/`·CLI)이 전부 깨진다.
>   그래서 Next 설정 파일도 `next.config.mjs`·`postcss.config.mjs` 로 두었다(확장자로 ESM 을 표시).

초기화 배너 등 상태 메시지는 **stderr** 로 나간다. stdout 은 `--json` 출력 전용이라
파이프로 넘겨 파싱해도 안전하다.

---

## 폴더 배치

```
saju_20260730/
├── app/                  Next.js App Router — 화면 2개 + API 3개
│   ├── page.tsx              입력 폼
│   ├── result/[id]/page.tsx  결과 화면 (지표는 SSR, 해석만 스트리밍)
│   └── api/
│       ├── saju/route.ts         계산 → 저장 → { id, summary }
│       ├── interpret/route.ts     해석 SSE 스트리밍 (+ 중복 과금 가드)
│       └── result/[id]/route.ts   저장된 결과 조회
├── components/           화면 조각 (form/ · result/ · ui/)
├── lib/                  웹 ↔ 기존 백엔드 어댑터
│   ├── legacy.ts             기존 CJS 모듈을 부르는 유일한 통로
│   ├── serverSaju.ts         입력 검증 + 기존 엔진 호출
│   ├── storage.ts            id 생성 · 파일 경로 일원화
│   ├── interpretStream.ts    해석 스트리밍 (llmInterpret.js 의 웹용 짝)
│   └── cities.ts             출생지 + 경도
├── index.js              라이브러리 진입점 — package.json 의 "main" 이 이걸 가리킨다
├── saju.js               대화형 CLI
├── llmInterpret.js       GPT 해석 (CLI 용, 비스트리밍)
├── interpret.js          해석 단독 실행 CLI — 재계산 없이 다시 해석
├── loadEnv.js            .env 로더 (상위 폴더까지 올라가며 찾는다)
├── data/                 JSON 2종
├── core/                 계산 코어
├── output/               리포트 렌더러 · LLM 축약본 · 저장
├── test/                 테스트 4종
├── prompts/              해석용 시스템 프롬프트 (.md — 코드에 문자열로 박지 않는다)
├── result/               축약본 저장
├── result_original/      원본 저장
└── interpretation/       해석본 저장 (.md)
```

웹 레이어(`app/`·`components/`·`lib/`)는 **기존 파일을 하나도 고치지 않고** 얹은 것이다.
예외는 `output/saveResult.js` 에 선택 인자 `baseName` 하나를 더한 것뿐이며(사용자 승인),
주지 않으면 기존과 똑같이 동작한다.

`index.js` 와 `saju.js` 는 진입점이라 루트에 남긴다. 나머지를 옮길 때는
**`core/sajuInit.js` 의 데이터 기본 경로**(`path.join(__dirname, '..', 'data')`)를 같이 고쳐야 한다.

---

## 파일별 기능

### 데이터 — `data/` (2종, 엔진이 없으면 동작하지 않음)

| 파일 | 내용 |
|---|---|
| `solar_terms_1900_2100.json` | 연도별 24절기 절입 시각. `data["1990"]["입춘"] = { longitude, utc, kst }` — `longitude` 는 지리 경도가 아니라 **태양 황경**(입춘 315° 등). 엔진은 이 중 12절만 사용. |
| `LUNAR_1900_2050.json` | 음력 월 테이블. `data["1900"] = [{ month, leap, start, days }]` — `start` 는 그 음력 달 초하루의 **양력** 날짜. **2050년 10월까지만** 존재. |

### 계산 코어 — `core/` (`index.js` 만 루트)

| 파일 | 줄 | 기능 |
|---|---|---|
| **`saju-engine.js`** | 664 | **수정 금지.** 검증 완료된 계산 엔진. 사주팔자 4기둥, 지장간, 십신, 오행, 대운, 절기 판정, 진태양시 보정, 한국 표준시 이력/서머타임, 음력→양력 변환. Node/브라우저 양쪽 지원. |
| `saju-relations.js` | 558 | 형충회합 판정. 육합/삼합/방합/충/형/파/해, 천간합충, 공망, 십이운성, 십이신살. 엔진 결과의 `pillars` 만 받아 `relations` 키를 덧붙이는 **순수 후처리** — 데이터 파일을 직접 읽지 않는다. |
| `sajuInit.js` | 207 | 두 JSON을 로드해 엔진에 주입. Node는 `fs`, 브라우저는 `fetch`. 중복 로드 방지(promise 캐싱), 실패 시 fail-fast. |
| `sajuApi.js` | 203 | 얇은 래퍼. ① 초기화 전 호출 차단 ② 음력 범위 에러 메시지 정제 ③ **대운 만 나이 보정**(아래 참조) ④ **대운 천간 십신 부착**(`engine.tenGodOf` 재사용) ⑤ `relations` 부착. |
| `index.js` | 123 | 진입점. 외부에서는 이 파일만 쓰면 된다. `init()` / 가드 붙은 `calculateSaju()` / **`calculateAndInterpret()`**(계산+저장+해석) / 원본 `engine` 노출. |

### 출력·저장 — `output/` (`saju.js` 만 루트)

| 파일 | 줄 | 기능 |
|---|---|---|
| `toLlmSummary.js` | 227 | 전체 결과 → LLM 프롬프트용 축약본 변환. 중복 필드·메타데이터 제거, 숫자 인덱스 제거, `trueSolarTimeNote`·`_designNote` 추가. **원본을 변형하지 않는다.** |
| `report.js` | 236 | 콘솔 리포트 렌더러 + 인자 CLI. `renderReport(result, opts)` 를 export 해 `saju.js` 와 공유. 인자는 **전체 원본**이다(축약본을 넘기면 `birthInfo` 가 없어 죽는다). |
| `saveResult.js` | 137 | 원본·축약본·해석본 저장. 파일명 규칙(`buildBaseName`)이 여기 하나뿐이라 세 폴더가 항상 같은 이름을 쓴다. `saju.js` 와 `index.js` 가 공유한다. |
| `saju.js` | 420 | 대화형 입력 스크립트. 7단계 질문, 입력 검증·재질문, 국내 69개 도시 선택, 결과 이중 저장, 이어서 GPT 해석 출력·저장. |

### 해석 계층 (루트)

| 파일 | 줄 | 기능 |
|---|---|---|
| `llmInterpret.js` | 262 | 프롬프트(`prompts/interpret-system.md`) + 축약본 → OpenAI `chat.completions` → 텍스트. 전송 전 `meta.name` 제거, 재시도 1회, SDK 에러를 조치 가능한 문구로 변환. `interpretSaju(summaryJson)` → `string`. **비스트리밍(CLI 용).** |
| `interpret.js` | 105 | 해석 단독 실행 CLI. 인자가 없으면 `result/` 의 최근 축약본을 쓴다 — **재계산 없이** 프롬프트만 바꿔 다시 돌릴 때. |
| `loadEnv.js` | 89 | `.env` 로더. `dotenv` 를 쓰지 않는다(의존성 최소화). 현재 폴더부터 위로 올라가며 찾는다 — 이 프로젝트의 `.env` 는 **상위 폴더**에 있다. 셸 환경변수가 파일보다 우선. 웹도 이 로더를 재사용한다. |

> **외부(OpenAI)로 나가는 곳은 두 곳뿐이다** — `llmInterpret.js`(CLI·비스트리밍)와
> `lib/interpretStream.ts`(웹·스트리밍). 더 늘리지 말 것.
> 프롬프트 로드·`meta.name` 제거·모델 선택은 **`llmInterpret.js` 한 곳에서만 정의하고**
> 웹 쪽은 그 함수를 그대로 재사용한다 — 그래서 프롬프트를 고치면 CLI 와 웹이 함께 바뀐다.

### 웹 어댑터 — `lib/`

| 파일 | 줄 | 기능 |
|---|---|---|
| `legacy.ts` | 112 | 기존 CommonJS 백엔드를 부르는 **유일한 통로**. `createRequire` 로 런타임 require — 번들에 넣으면 `__dirname` 이 바뀌어 데이터·프롬프트를 못 찾는다(아래 웹앱 절 참조). |
| `serverSaju.ts` | 217 | 폼 입력 검증(필드별 오류 메시지) + 기존 `calculateSaju()`·`toLlmSummary()` 호출. **계산·축약을 다시 구현하지 않는다.** 절기 데이터는 모듈 스코프에서 1회만 로드. |
| `storage.ts` | 140 | `id` 생성(`YYYYMMDD-HHmmss_랜덤6자`), 세 폴더 경로 일원화, path traversal 방지. 저장은 `output/saveResult.js` 재사용. **파일 경로 조립은 이 파일에서만** 한다(DB 로 교체할 때 여기만 갈아끼운다). |
| `interpretStream.ts` | 95 | 해석 SSE 스트리밍. 프롬프트·개인정보 제거·모델은 `llmInterpret.js` 것을 그대로 쓰고, **스트리밍 호출 방법만** 새로 정의한다. |
| `cities.ts` | 73 | 출생지 + 경도. 현재 placeholder 23개(TODO). 위도는 쓰지 않는다. |

### 테스트 — `test/`

| 파일 | 줄 | 검증 대상 |
|---|---|---|
| `smoke-test.js` | 118 | 데이터 로딩, 초기화 가드, 중복 로드 캐싱, 양력/음력/윤달 3케이스, 범위 밖 에러 메시지. |
| `relations-test.js` | 621 | **메인 테스트.** 십이운성 표 자동 검산, 공망 60갑자 전수, 관계표 구조, 십이신살 48칸 대조, 삼합·방합 4국 전수, 대운 만 나이 경계, 대운 십신 8주기 검산, 쌍 표기 순서, LLM 축약 변환. |
| `llm-interpret-test.js` | 149 | 프롬프트 로드, 메시지 구성(system=프롬프트 원문 / user=축약본 JSON 만), **전송 전 `meta.name` 제거**, 원본 파일 오투입 차단, 그리고 마지막에 **실제 API 호출 1회**. ⚠ 비용이 들어 `npm test` 에 넣지 않았다 — `npm run test:llm` 으로만 돈다. 키가 없으면 실호출만 건너뛴다. |
| `web-parity-test.js` | 202 | **웹 ↔ CLI 결과 완전 일치 대조.** 6개 케이스(시각 미상·여성·음력 윤달·진태양시 경계·타 지역)를 API 와 기존 모듈로 각각 계산해 축약본 전체를 비교하고, 첫 차이 지점을 경로까지 알려 준다. 입력 검증 5종과 path traversal 3종도 확인. 웹 서버가 떠 있어야 한다(API 호출은 무료 — 해석은 부르지 않는다). |

### 출력 폴더 (자동 생성)

| 폴더 | 내용 |
|---|---|
| `result_original/` | `{ meta, input, result }` — `result` 는 `calculateSaju()` 반환값 **그대로**. 감사·디버깅용. |
| `result/` | `toLlmSummary()` 축약본. LLM 프롬프트에 넣는 용도. |
| `interpretation/` | LLM 해석본 `.md`. 머리말 주석에 모델명·근거 축약본 경로·생성 시각이 박혀 있다. |

파일명은 세 폴더가 동일(해석본만 확장자 `.md`): `<이름>_<생년월일시>_<생성타임스탬프>`
(음력이면 날짜 앞에 `L`, 시각 미상이면 시각 자리에 `NA`)
→ 같은 이름의 세 파일을 나란히 놓으면 **원본 → 축약 → 해석** 이 어디서 어긋났는지 바로 짚을 수 있다.

`result/` 는 같은 프로세스에서 LLM 을 부르더라도 **파일로 계속 남긴다.** LLM 에 실제로 먹인
입력의 스냅샷이라, 해석이 이상할 때 엔진·축약·LLM 중 어디가 문제인지 가르는 유일한 증거이고
프롬프트만 바꿔 재계산 없이 다시 돌릴 수 있다.

---

## 구조

```
data/*.json
      ↓
core/saju-engine.js  (수정 금지)
      ↑
      ├── core/sajuInit.js       데이터 주입 (data/ 를 읽는 유일한 곳)
      ├── core/saju-relations.js 관계 판정
      └── core/sajuApi.js        가드 + 대운 보정 + relations 부착
                ↑
            index.js  ← 외부는 여기만 사용
                ↑
      ┌─────────┴──────────────┐
 output/report.js ──→ output/toLlmSummary.js      prompts/interpret-system.md
      ↑              buildTrueSolarNote 공유                   ↓
      └──── saju.js ───────────┘                               │
                 └──────── 축약본 1개 ──┬──→ output/saveResult.js  (result/ 에 먼저 저장)
                                        └──→ llmInterpret.js ──→ OpenAI API
                                                  meta.name 제거 후 전송
```

`saju.js` 는 `calculateSaju()` 를 **한 번만** 부르고 그 하나의 결과로 터미널 리포트와 축약본을
둘 다 만든다. 같은 객체의 두 투영이므로 사실 자체가 어긋날 수 없다.
축약본도 **한 번만** 만들어 `result/` 저장과 LLM 입력이 같은 객체를 쓴다 —
"저장된 파일이 곧 LLM 이 읽은 것"이라는 스냅샷 성질은 이 한 줄에 달려 있다.
데이터는 위에서 아래로만 흐른다. 해석 계층은 엔진을 호출하지 않고 축약본만 받는다.

### 사용법

```js
const saju = require('./saju_20260730');

async function main() {
  await saju.init();          // 실패하면 reject → 앱이 뜨지 않아야 함(fail-fast)
  app.listen(3000);
}
main().catch(e => { console.error(e.message); process.exit(1); });

const r = saju.calculateSaju({
  calendar: 'solar',          // 'solar' | 'lunar'
  year: 1990, month: 6, day: 15,
  isLeapMonth: false,         // 음력 윤달
  hour: 12, minute: 0,
  gender: 'M',                // 대운 방향을 정함
  longitude: 126.9784,        // 진태양시 보정
  dayBoundary: 'midnight'     // 'midnight'(조자시) | 'zi'(야자시)
});
if (r.error) { /* 사용자용 메시지 */ }
```

계산 + 저장 + GPT 해석까지 한 번에 (API 엔드포인트용):

```js
const out = await saju.calculateAndInterpret(input, {
  name: '홍길동', birthplace: '서울', timeUnknown: false
  // save: false     저장 생략
  // interpret: false 해석 생략 (외부 전송 없음)
});

if (out.error) return res.status(400).json({ message: out.error });

res.json({
  result: out.result,                 // 항상 있다
  summary: out.summary,               // 항상 있다
  interpretation: out.interpretation, // 실패하면 null
  error: out.interpretationError      // 실패 사유 (성공하면 null)
});
```

**해석이 실패해도 `result` 와 `summary` 는 항상 들어 있다.** 이 함수는 해석 실패로 throw 하지 않는다.

브라우저는 `core/saju-engine.js` → `core/saju-relations.js` → `core/sajuInit.js` → `core/sajuApi.js`
순서로 로드한 뒤 `await SajuInit.init({ basePath: '/data/' })`. **로드 순서가 틀리면 동작하지 않는다.**
(Node 는 `basePath` 를 안 주면 `core/` 기준 `../data/` 를 본다.)

---

## 해석 계층 (GPT API)

`node saju.js` 는 지표 리포트를 찍은 뒤 **이어서 해석본**을 출력한다. 순서는 언제나
**지표 → 저장 → 해석** 이다. 해석이 지표보다 먼저 나오는 일은 없고,
축약본은 해석보다 **먼저** 파일로 남는다(무엇을 먹였는지가 증거로 남아야 하므로).

### 개인정보 — 무엇이 어디로 나가는가

**계산은 전부 이 컴퓨터 안에서 이뤄진다.** 엔진·절기·음력 데이터 모두 로컬이고 네트워크를 쓰지 않는다.
**해석 단계에서만** 축약본이 OpenAI API 로 전송된다.

| | 나가는가 |
|---|---|
| 생년월일시·성별·출생지, 그로부터 계산된 지표(팔자·십신·오행·형충회합·대운) | **나간다** |
| 이름(`meta.name`) | **나가지 않는다** — 전송 직전에 뗀다 |
| `--no-llm` 으로 실행하면 | **아무것도 나가지 않는다** |

이름을 빼는 이유: 시스템 프롬프트가 이름을 참조하지 않을 뿐 아니라 "JSON에 없는 정보(이름 뜻풀이 등)를
지어내지 마라"로 오히려 금지하고 있어, **빼도 해석 결과가 달라지지 않는다.**
구현은 `llmInterpret.js` 의 `stripPersonalFields()` 이고 `test/llm-interpret-test.js` 가 검사한다
(원본 객체를 변형하지 않는지도 함께 본다 — 저장되는 축약본에는 이름이 남아야 한다).

`meta.timeUnknown` 은 **반드시 남긴다.** 프롬프트가 직접 참조해서, 시각 미상이면 시주 해석에
"참고용"이라고 밝히게 돼 있다.

### 전제 조건

```bash
npm install                    # openai SDK
# .env 에 OPENAI_API_KEY=sk-... 를 넣는다
```

`.env` 는 **상위 폴더(`c:\SAZU\.env`)** 에 있다. `loadEnv.js` 가 현재 폴더부터 위로 올라가며
찾으므로 어디에 두든 동작하지만, 위치를 옮기면 그 사실을 알고 옮길 것.
`.env` 는 `.gitignore` 에 포함돼 있어 커밋되지 않는다.

### 설정

| 환경변수 | 기본값 | 뜻 |
|---|---|---|
| `OPENAI_API_KEY` | (필수) | 없으면 조치 방법과 함께 즉시 실패한다 |
| `OPENAI_MODEL` | `gpt-5.6-terra` | 사용할 모델. `llmInterpret.js` 의 `MODEL` 상수를 덮어쓴다 |
| `OPENAI_TIMEOUT_MS` | `180000` | 추론 모델은 느릴 수 있어 넉넉히 잡았다 |
| `ADMIN_KEY` | (없음) | `/admin` 결과 목록·내려받기. **없으면 관리자 기능이 아예 꺼진다** |

CLI 플래그 (환경변수보다 우선)

| 명령 | 플래그 |
|---|---|
| `saju.js` | `--no-llm` (해석 생략 = 전송 없음) · `--model <이름>` · `--no-save` |
| `interpret.js` | `--model <이름>` · `--save` · `--help` |

### 모델을 바꾸려면

`llmInterpret.js` 맨 위의 `MODEL` 상수 **한 줄**이다(또는 `OPENAI_MODEL` 환경변수).

> ⚠ `gpt-5.6-terra` 는 **`temperature` 를 지원하지 않는다.** 기본값(1) 외의 값을 보내면
> `400 Unsupported value` 로 실패한다. 그래서 호출부에 `temperature` 를 넣지 않았다.
> **모델을 바꿀 때 이 제약이 함께 바뀔 수 있으니 확인할 것** — 무심코 `temperature` 를
> 되살리면 지금 모델에서는 모든 호출이 깨진다.

### 프롬프트는 코드가 아니라 `.md` 에 있다

- `system` 메시지 = `prompts/interpret-system.md` **원문 그대로**
- `user` 메시지 = 축약본 JSON **하나뿐**

`user` 쪽에 "이걸 해석해 줘" 같은 문장조차 넣지 않는다. 지침이 `.md` 와 코드 두 곳으로
갈리면 프롬프트만 고쳐도 동작이 안 바뀌는 상황이 생기기 때문이다.
**해석 톤·구성·금지사항을 바꾸려면 `.md` 만 고치면 되고 코드는 건드릴 필요가 없다.**

#### 어조는 아홉 항목이 같다 — 분량도 같다

프롬프트는 **아홉 항목 모두 쉬운 말**로, **모두 비슷한 분량**으로 쓰도록 지시한다.
예전에는 2~6번을 짧은 설명체로 두고 용어·수치를 그쪽에 몰아 두었는데,
그러면 그 다섯 항목이 지표를 옮겨 적은 것에 그쳐 읽히지 않았다.

지금 규칙은 **쉬운 말이 먼저, 근거 용어는 괄호로 한 번**이다.

> ❌ "신강 사주이며 용신은 수(水)입니다."
> ⭕ "타고난 기운이 넉넉한 편이라 스스로 밀고 나가는 힘이 있습니다. 다만 그만큼
>    열기가 쉽게 올라와서, 식혀 주는 물의 기운이 필요합니다(신강·용신 수)."

**근거를 없앤 것이 아니다.** 판단(강약·용신·없는 십신 등)은 그대로 남기되 쉬운
문장으로 말하게 한 것이고, 9번만은 괄호 용어조차 쓰지 않는다(앞에서 다 밝혔으므로).
`test/llm-interpret-test.js` 가 `system` 은 원문과 완전 일치, `user` 는 축약본 JSON 만인지 검사한다.

#### `### N. 제목` 형식은 스타일이 아니라 화면 동작이다

결과 화면이 이 제목 줄로 해석문을 **아홉 덩어리로 잘라** 1번은 펼치고 2~9번은 접는다
(`components/result/InterpretSections.tsx`). 형식을 바꾸면 항목이 안 나뉜다.
파싱에 실패하면 전문을 그대로 렌더하므로 **글이 사라지지는 않지만** 접기가 동작하지 않는다.
이 프로젝트에서 **화면이 해석문 구조에 의존하는 유일한 지점**이라, 파싱은 그 파일 한 곳에만 둔다.

### 실패해도 계산 결과는 살린다

OpenAI 가 죽었거나 키가 틀렸다는 이유로 **이미 정확히 계산된 사주를 못 보게 되면 안 된다.**

- `index.js` 의 `calculateAndInterpret()` 은 해석 호출만 `try` 로 감싸고, 실패 사유를
  `interpretationError` 에 담아 돌려준다. **`result` 와 `summary` 는 항상 들어 있다.**
- `saju.js` 도 마찬가지로 지표·저장을 끝낸 뒤에 해석을 부르고, 실패는 안내 문구로 끝낸다.

재시도는 **1회**다. 다만 400·401·404 처럼 다시 걸어도 같은 답이 오는 실패는 재시도하지 않고
즉시 알려준다(`isRetryable()`). 429·5xx·타임아웃만 한 번 더 시도한다.

```bash
node interpret.js            # result/ 의 최근 축약본으로 해석 (계산 안 함)
node interpret.js --save     # interpretation/ 에 저장까지
```

이 단독 실행 경로가 있어서 **프롬프트를 고칠 때마다 사주를 다시 계산할 필요가 없다.**
`result/` 를 계속 파일로 남기는 이유가 바로 이것이다.

### 실측 (gpt-5.6-terra)

입력은 약 4,000~4,800 토큰이다. 출력은 프롬프트의 분량 지시에 그대로 따라간다.

| | 출력 토큰 | 소요 |
|---|---|---|
| 2~6번이 짧던 시절 | 2,400~2,500 | 20~26초 |
| **아홉 항목 모두 길게 (현재)** | **4,500~5,000 예상** | **40~60초 예상** |

터미널에 매번 사용량이 찍히므로 비용이 눈에 보인다. **줄이고 싶으면 코드가 아니라
`prompts/interpret-system.md` 의 항목별 분량 지시를 고칠 것.**

> ⚠ 분량을 되돌리면 **화면 대기 시간도 같이 줄어든다.** 결과 화면은 생성이 끝날 때까지
> 해석을 보여 주지 않으므로(아래 "로딩 순서") 출력 분량이 곧 사용자가 기다리는 시간이다.
> 현재 수치는 프롬프트 지시에서 추정한 값이고, 실측하면 이 표를 갱신할 것.

---

## 웹앱 (Next.js)

```bash
npm run dev                  # http://localhost:3000
npm run build && npm start   # 프로덕션
```

화면은 둘이다. `/` 에서 정보를 넣고 제출하면 `/result/{id}` 로 이동한다.

### 웹은 기존 백엔드를 고치지 않고 감싸기만 한다

```
app/api/saju/route.ts
      ↓
lib/serverSaju.ts   폼 입력 검증 → 엔진 입력으로 변환
      ↓
lib/legacy.ts       ← 기존 CJS 모듈을 부르는 유일한 통로
      ↓
index.js → core/    (기존 코드, 손대지 않음)
      ↓
lib/storage.ts      → output/saveResult.js 로 세 폴더에 저장
```

**계산·축약·저장 로직을 웹에서 다시 구현하지 않는다.** `lib/` 이 하는 일은 입력 검증과
호출뿐이다. 같은 판정이 두 벌 생기면 웹과 CLI 결과가 갈라지기 때문이다(작업규칙 4번).

### `lib/legacy.ts` — 왜 그냥 `import` 하지 않는가

기존 모듈들은 자기 위치를 `__dirname` 으로 잡는다(`core/sajuInit.js` 는 `../data`,
`llmInterpret.js` 는 `prompts/interpret-system.md`). 이 파일들을 번들에 넣으면 `__dirname` 이
`.next/server/...` 로 바뀌어 **데이터·프롬프트를 못 찾는다.** 그렇다고 그 파일들을 고치는 것은
수정 금지 대상이라 불가하다.

→ `createRequire` 로 런타임에 Node 가 직접 require 하게 한다. 번들러가 손대지 않으므로
`__dirname` 이 실제 위치를 가리키고, 기존 코드가 CLI 에서와 똑같이 동작한다.
**웹에서 기존 백엔드를 부를 때는 반드시 이 파일을 거칠 것.**

### API

| 메서드 · 경로 | 하는 일 |
|---|---|
| `POST /api/saju` | 계산 → 저장 → `{ id, summary }`. 실패 시 400 + `errors[{field, message}]` |
| `POST /api/interpret` | `{ id }` → 해석 **SSE 스트리밍**. 끝나면 `interpretation/{id}.md` 에 저장 |
| `GET /api/result/[id]` | 저장된 축약본 + 해석(있으면). 없는 id 는 404 |
| `GET /api/admin/results?key=` | 저장된 결과 목록 (최신순). 인증 필요 |
| `GET /api/admin/export?key=&format=summary` | **축약본만** 내려받기(JSON). 기본값. 인증 필요 |
| `GET /api/admin/export?key=&format=interpretation` | **해석문만** 내려받기(JSON, 항목별). 인증 필요 |

### 관리자 화면 — `/admin`

저장된 결과 목록을 보고 PC 로 내려받는 화면이다. Railway 대시보드에는 파일 탐색기가 없어서,
서버에 쌓인 결과를 확인할 방법이 필요해 만들었다.

**기본은 꺼져 있다.** `ADMIN_KEY` 환경변수(16자 이상)를 설정해야 동작한다 —
기본값을 두거나 "키 없으면 통과" 로 만들면 설정을 잊은 순간 남의 생년월일 목록이 공개된다.
키가 없을 때 401 이 아니라 **404** 로 답하는 것도 의도다(화면의 존재 자체를 드러내지 않는다).

- `?key=...` 로 들어가면 바로 목록, 없으면 화면에서 키를 입력한다
- 키를 `localStorage` 에 저장하지 않는다 (공용 PC 에서 다음 사람이 열 수 있다)
- 내려받기 **버튼이 둘**이다 — 축약본(JSON)과 해석문(TXT). 감사용 원본(`result_original`)은
  용량이 몇 배라 제외한다. 필요하면 `railway ssh` 로 직접 받는다
- ⚠ 이 화면은 이름·생년월일을 그대로 보여 준다. 화면 공유·스크린샷 주의

#### 왜 한 파일이 아니라 두 파일인가

예전에는 축약본과 해석문을 JSON 하나에 담았다. 그러면 **해석문 전체가 한 문자열에
통째로 들어가** 어떤 뷰어로 열어도 읽을 수가 없었다. 성격이 다른 두 가지라
처음부터 나눈다 — 축약본은 **계산 지표**, 해석문은 **사람이 읽는 글**이다.

zip 으로 묶지 않는 것은 예전과 같은 이유다(새 의존성 없이, Windows 에서 바로 열리게).
그래서 버튼이 둘이고 각각 한 파일을 받는다.

해석문 JSON 은 `### N.` 로 잘라 **항목별 배열**로 담는다.

```json
{ "id": "...", "name": "홍길동", "sajuString": "庚午 壬午 辛亥 乙未",
  "sections": [ { "no": 1, "title": "총평", "body": "…" }, … ],
  "text": null }
```

- `body` 는 **화면에 보이는 글 그대로**이고 마크다운 표시(`**`)만 걷어냈다.
  글자는 하나도 바꾸지 않는다 — 화면 원문과 글자 수까지 일치하는지 대조해 확인했다.
- 항목을 못 자른 건(형식 이탈)은 `sections` 를 비우고 `text` 에 전문을 담는다.
  **어떤 경우에도 글을 잃지 않는다.**

> ⚠ `Content-Disposition` 헤더 값은 **ByteString(0~255)이라 한글을 직접 넣으면 500 이 난다.**
> `filename=` 에는 ASCII 이름을 두고 한글은 `filename*=UTF-8''<퍼센트인코딩>` 으로 싣는다
> (`disposition()` 헬퍼). 최신 브라우저는 `filename*` 을 우선해 한글 이름으로 저장한다.

#### 내려받기는 과금되지 않는다

이 라우트는 `lib/interpretStream` 을 **임포트하지 않는다.** 저장된 `interpretation/{id}.md`
를 읽어 형식만 바꿀 뿐이라 몇 번을 받아도 0원이다. 형식(축약본/해석문)과도 무관하다.

돈이 드는 곳은 **해석문 파일이 없을 때 결과 페이지를 여는 것** 하나뿐이다
(위 "중복 과금 방지"). 그래서 **프롬프트를 고쳐도 이미 저장된 해석은 바뀌지 않는다** —
파일이 있으면 GPT 를 건너뛰기 때문이다. 옛 해석을 새 문체로 바꾸려면
`interpretation/{id}.md` 를 지우고 다시 열어야 하고, 그때는 건당 비용이 든다.

#### 항목 분할은 `lib/interpretSections.ts` 한 곳에서만

화면(`components/result/InterpretSections.tsx`)과 내려받기가 **같은 함수**를 쓴다.
두 벌로 두면 화면과 파일이 갈라진다(작업규칙 4번). 노드 API 를 쓰지 않아
클라이언트에서도 그대로 임포트된다.

`/api/interpret` 의 이벤트: `delta`(조각) · `cached`(저장돼 있던 것) · `done` · `error`.
첫 조각을 보낸 뒤에는 이미 200 이 나갔으므로 **실패도 본문 이벤트로** 전달한다 —
클라이언트는 `error` 이벤트를 반드시 처리해야 한다.

### 중복 과금 방지 (두 겹)

해석은 호출마다 돈이 든다. 결과 화면은 새로고침·재방문이 잦아서 가드가 두 겹이다.

1. **서버**: `interpretation/{id}.md` 가 이미 있으면 GPT 를 부르지 않고 저장된 내용을 보낸다.
2. **클라이언트**: `ref` 로 한 번만 요청한다. React StrictMode 는 개발 모드에서 effect 를
   두 번 실행하는데, 두 요청이 동시에 출발하면 둘 다 서버 캐시를 못 보고 **GPT 를 두 번 부른다.**

또 결과 페이지는 저장된 해석이 있으면 **서버에서 같이 내려보내** 요청 자체를 만들지 않는다.

### 로딩 순서 (이 화면의 설계)

계산 결과(팔자·오행·관계·대운)는 **서버에서 읽어 첫 페인트에 다 들어간다.**
전체를 로딩 화면으로 막지 않는다 — 그동안 아무것도 못 보면 사용자가 떠난다.

생성 중에는 **지표 카드 위에** "결과 생성중입니다 · N초" 배너가 뜬다. 지표는 그대로
읽을 수 있고, 다 만들어지면 해석 카드로 **자동 스크롤**한다.

**스트리밍 조각을 화면에 뿌리지 않는다.** 아홉 항목이 모두 길어져(위 "실측") 글이
차오르는 동안 페이지가 계속 늘어나면 읽던 자리를 잃는다. 그래서 `ResultBody` 가
조각을 모아 두었다가 `done` 에서 한 번에 넘긴다. SSE 스트리밍 자체는 그대로 쓴다 —
서버·API 는 바뀌지 않았고 클라이언트가 표시 시점만 늦춘 것이다.

⚠ 그만큼 대기가 길어지므로 배너에 **경과 초**를 띄운다. 40~60초를 진행 신호 없이
기다리게 하면 멈춘 줄 안다. 분량을 줄이면 이 부담도 같이 줄어든다.

**저장된 해석을 다시 열 때는 배너도 스크롤도 없다.** 재방문·새로고침인데 화면이
저절로 움직이면 놀란다 — `initialText` 가 있으면 fetch 자체를 하지 않는다.

#### 상태가 `ResultBody` 에 있는 이유

배너는 지표 **위**, 해석은 지표 **아래**다. 두 위치가 같은 상태를 봐야 해서
`components/result/ResultBody.tsx` 가 지표 카드를 `children` 으로 받아 감싼다.
**지표의 SSR 은 그대로다** — 서버에서 만든 엘리먼트를 넘기는 것뿐이라
`page.tsx` 는 여전히 서버 컴포넌트이고 첫 페인트에 지표가 다 들어 있다.

### 저장 파일명이 CLI 와 다른 이유

| | 파일명 |
|---|---|
| CLI | `이름_생년월일시_타임스탬프` |
| 웹 | `YYYYMMDD-HHmmss_랜덤6자` (불투명 id) |

웹의 id 는 **URL 에 그대로 들어간다.** 공유 링크에 실명이 드러나면 안 되고, 동명이인·중복
제출도 구분해야 한다. 두 규칙이 같은 폴더를 쓰지만 이름이 겹치지 않는다.

`id` 는 파일 경로에 들어가므로 **영숫자·하이픈·언더스코어만** 허용한다(`lib/storage.ts` 의
`isValidId`). `..`, `/`, 널바이트가 섞이면 `result/` 밖의 파일을 읽거나 덮어쓸 수 있다.
경로 조립은 `lib/storage.ts` 에서만 한다 — 나중에 DB 로 바꿀 때 이 파일만 갈아끼우면 된다.

### 환경변수 — `.env` 는 상위 폴더에 있다

Next.js 는 **프로젝트 루트의 `.env` 만** 읽는다. 이 프로젝트의 `.env` 는 상위
폴더(`c:\SAZU\.env`)에 있어서 Next.js 가 못 찾는다.

→ `lib/interpretStream.ts` 가 기존 CLI 용 `loadEnv.js` 를 그대로 불러 채운다(위로 올라가며
찾는 일을 이미 하는 코드라 로더를 두 벌 만들지 않았다). 셸에서 준 값이 파일보다 우선이다.
`.env` 를 프로젝트 루트로 옮기거나 복사해도 동작한다.

### 출생지 목록

`lib/cities.ts` 의 `CITIES` 배열이다. **현재는 placeholder 23개**이고 사용자가 전달할
목록으로 갈아끼울 예정이다(파일 상단 TODO). 목록만 바꾸면 되고 폼·API 는 고칠 필요가 없다.

⚠ 기존 CLI(`saju.js`)의 69개 목록과 **겹치는 도시는 경도 값을 맞출 것.** 다르면 같은 입력에
다른 시주가 나올 수 있다(시진 경계 근처에서 최대 ~12분 차이가 결과를 바꾼다).
목록에 없는 도시를 조용히 서울로 대체하지 않는다 — 400 으로 되묻는다.

### 배포 — 서버리스(Vercel) 불가

결과를 **파일로** 저장하는 구조다(`result/`·`result_original/`·`interpretation/`).
Vercel 같은 서버리스 환경은 파일시스템이 요청마다 초기화되므로, 계산은 되지만
**결과 링크를 다시 열 수 없다.** 디스크가 유지되는 환경에 배포할 것 —
**Railway · Render · Fly.io**, 또는 직접 운영하는 VPS.

서버리스로 가야 한다면 `lib/storage.ts` 를 DB·오브젝트 스토리지 구현으로 갈아끼우는 것이
먼저다(그래서 경로 조립을 그 파일 하나에 몰아 두었다).

#### 영구 볼륨은 하나인데 저장 폴더는 세 개다

Railway·Render 는 보통 **서비스당 볼륨 하나를 한 경로에만** 마운트한다. 세 폴더를 각각
마운트할 수 없으므로, 볼륨 안에 세 폴더를 만들고 프로젝트 루트에서 링크로 가리킨다.

`scripts/link-storage.js` 가 그 일을 한다. `SAJU_STORAGE_DIR` 을 주면 서버 시작 전에
`result/`·`result_original/`·`interpretation/` 을 볼륨으로 연결한다 —
**기존 저장 코드(`output/saveResult.js`)를 고치지 않아도** 볼륨에 쓰인다.

- 컨테이너가 재시작돼도 안전하다(이미 연결돼 있으면 그대로 둔다).
- 링크를 만들 수 없는 환경이면 **파일을 옮기기 전에** 실패한다 — 옮긴 뒤 실패하면
  결과물이 엉뚱한 곳에 남고 앱은 못 찾는다.
- `SAJU_STORAGE_DIR` 이 없으면 아무것도 하지 않는다(로컬 개발은 프로젝트 폴더에 그대로 저장).

#### 배포 절차 (Railway 기준, Render 도 거의 같다)

**1. 이 폴더를 저장소 루트로 올린다.** 상위 `c:\SAZU` 를 올리면 다른 프로젝트와
`.env`(비밀키)까지 딸려 간다. `saju_20260730/` 안에서 `git init` 할 것.

```bash
cd saju_20260730
git init && git add . && git commit -m "사주 웹앱"
git remote add origin <GitHub 저장소>
git push -u origin main
```

`.gitignore` 가 `node_modules/`·`.next/`·`.env`·개인 결과물 3폴더를 빼고,
**`data/` 는 포함**시킨다(없으면 엔진이 fail-fast 로 안 뜬다).

**2. 서비스를 만들고 저장소를 연결한다.** Node 20.9+ 가 필요하다(`engines` 에 명시).

| 설정 | 값 |
|---|---|
| Build Command | `npm install && npm run build` |
| Start Command | `npm run start:prod` |

`start:prod` 는 볼륨을 연결한 뒤 `next start -H 0.0.0.0` 을 실행한다.
`0.0.0.0` 이 없으면 컨테이너 밖에서 접속되지 않는다. 포트는 플랫폼이 주는 `PORT` 를 따른다.

**3. 볼륨을 붙인다.** 마운트 경로를 정하고(예: `/data`) 같은 값을 `SAJU_STORAGE_DIR` 에 넣는다.
**이 둘이 다르면 결과가 재배포마다 사라진다.**

**4. 환경변수**

| 이름 | 값 | 필수 |
|---|---|---|
| `OPENAI_API_KEY` | `sk-...` | 필수 (없으면 계산만 되고 해석은 실패) |
| `SAJU_STORAGE_DIR` | 볼륨 마운트 경로 (예 `/data`) | 필수 (없으면 결과가 사라진다) |
| `NEXT_PUBLIC_SITE_URL` | 배포된 주소 | 권장 (카톡 링크 미리보기용 절대 URL) |

`.env` 는 커밋되지 않으므로 키는 **플랫폼 환경변수로** 넣어야 한다. `.env.example` 참고.

#### 카톡으로 공유할 때

- **HTTPS 로 열 것.** 카톡 인앱 브라우저는 http 주소에 경고를 띄운다. Railway·Render 는
  기본 도메인에 HTTPS 를 붙여 준다.
- 미리보기 카드 문구는 `app/layout.tsx` 의 `openGraph` 다. 절대 URL 이 필요해서
  `NEXT_PUBLIC_SITE_URL` 을 쓴다 — 실제 주소와 다르면 미리보기가 깨진다.
- **카톡은 미리보기를 캐싱한다.** 문구를 바꿨는데 옛 카드가 나오면
  [카카오 디버거](https://developers.kakao.com/tool/debugger/sharing)에서 캐시를 초기화한다.
- 결과 URL 의 `id` 는 추측하기 어려운 난수를 포함한다. **링크를 아는 사람은 그 결과를
  볼 수 있으니**, 남의 사주 링크를 단체방에 올리지 않도록 주의할 것.

#### 같은 와이파이에서 폰으로만 먼저 볼 때

배포 없이 확인하려면 호스트를 열어 주기만 하면 된다.

```bash
npm run dev:lan          # next dev -H 0.0.0.0
```

PC 의 LAN IP 로 접속한다(예: `http://192.168.0.10:3000`). 같은 와이파이에서만 열리고,
http 라서 카톡 인앱 브라우저가 경고를 띄울 수 있다. Windows 방화벽이 Node 인바운드를
막고 있으면 허용해 줄 것.

---


## 확정된 판정 규칙 (임의로 바꾸지 말 것)

사용자와 합의해 확정한 것들. 변경하려면 반드시 먼저 확인할 것.

| 항목 | 규칙 |
|---|---|
| **십이운성** | **음간역행**. 을·정·기·신·계는 역행. 테스트가 "건록 자리 = 각 천간의 록"을 자동 검산하므로 동생동사로 바꾸면 즉시 실패한다. |
| **오미합 화(化)** | `화`. 토·불화 이설은 `transformNote` 에 기록. |
| **삼합** | 3글자=`삼합` / 왕지+1=`반합` / 왕지 없이 2글자=**`가합`**(`valid:false`) |
| **방합** | 3글자=`방합` / 왕지+1=`반방합` / 왕지 없이 2글자=**`미성립`**(`valid:false`) |
| **`valid:false` 취급** | 배열에는 `missing`(빠진 글자)과 함께 남기고 **`summary` 집계에서만 제외**. 원국 해석에 합으로 반영 금지, `missing` 은 대운·세운 예측 참고용. |
| **파·해** | `branches` 에는 남기되 `summary` 집계에서 제외 (유파 편차). `summary` 키는 `합/충/형/공망` 4개뿐. |
| **십이신살** | 12개 전체. 일지 기준이 표준(`일지기준`), `년지기준` 은 참고용으로 원본에만 유지. 길신 태그는 **장성살·반안살 2개뿐**. |
| **천간충** | 갑경·을신·병임·정계 4쌍. 무·기토는 충 없음(소수설 제외). |
| **쌍 표기 순서** | 관례 순 — `을신충`(신을충 아님), `자축합`(축자합 아님). `pair` 를 뒤집으면 `pillarNames` 도 같이 뒤집어 짝을 유지한다. |
| **엔진 경계** | 합의 화(化) 성립 여부, 탐합망충, 길흉, 신강신약은 **판정하지 않는다.** `transform` 은 후보값일 뿐. |
| **대운 십신 흐름** | 대운 천간은 월간에서 한 칸씩 연속하므로 십신은 항상 고정 순환의 한 구간이다 — 순행이면 비겁→식상→재성→관성→인성, 역행이면 그 반대. **어떤 사주든 "깔끔하게" 흐른다.** 사주별로 다른 것은 시작 지점뿐이므로, 흐름 자체를 길흉으로 평가하면 안 된다(프롬프트에 명시돼 있다). |

이 규칙들은 `relations._note` 에 실려 결과 JSON에 그대로 나가고, `relations-test.js` 가 문구 존재까지 검사한다.

---

## 알려진 제약 / 주의사항

**1. 국내 출생 전제**
엔진의 표준시 이력(`STANDARD_TIME_HISTORY`)이 한국 기준이라, 해외 출생이면 입력 벽시계를 한국 표준시로 잘못 해석한다. 도시 목록도 국내 69개만. 해외 지원은 별도 작업 필요.

**2. 위도는 쓰지 않는다**
태양 남중 시각은 경도와 균시차로만 결정되므로 위도가 필요 없다. 코드 어디에도 위도 필드가 없는 것은 누락이 아니라 의도다.

**3. 음력은 2050년 10월까지**
`LUNAR_1900_2050.json` 범위. 벗어나면 `지원 범위를 벗어난 음력 연도입니다 (1900~2050)` 로 안내한다. 양력은 1900~2100.

**4. 대운 만 나이는 API 레이어에서 보정한다**
엔진의 `calculateLuck()` 은 `birthYear` 만 받아 나이를 `현재연도 − 출생연도` 로 계산한다. 생일이 안 지났으면 한 살 많게 나와 대운이 한 구간 앞서간다.
**엔진은 월/일을 아예 받지 않아 그 안에서는 고칠 수 없다.** 그래서 `sajuApi.correctLuckAge()` 가 생년월일 전체로 만 나이를 다시 구해 `cycles` 에서 맞는 구간을 고른다.
→ **`saju-engine.js` 를 직접 쓰면 이 보정이 안 걸린다. 반드시 `index.js` 를 통해 쓸 것.**

**5. 대운 연도는 생일 기준 날짜 범위로 표기**
대운 전환은 생일에 일어나므로 달력 연도로는 한 해씩 어긋난다. `cycles[i].startDate/endDate` 에 정확한 범위가 들어 있다(`2016-10-23 ~ 2026-10-22`). 2월 29일생은 비윤년에 2/28로 맞춘다.

**6. 출생 시각 미상**
엔진은 시각을 안 주면 12시로 채운다. 그러면 시주가 그럴듯하게 나오지만 **근거가 없다.** `saju.js` 에서 `모름` 을 입력하면 경고 블록과 `⚠` 표시가 붙고, 일주도 자정 무렵이면 어긋날 수 있음을 안내한다.

**7. 진태양시 보정이 시주를 바꿀 수 있다**
같은 시각이라도 지역에 따라 최대 ~12분 차이가 난다. 시진 경계(2시간마다) 근처면 시주가 통째로 달라지고, 시주 십신·지장간·형충회합·십이신살까지 연쇄로 바뀐다.

**8. 해석에는 인터넷과 API 키가 필요하고, 호출마다 비용이 든다**
계산은 오프라인으로 되지만 해석은 OpenAI 를 부른다. 키가 없거나 네트워크가 끊기면 해석만 실패하고
지표는 정상 출력된다(위 "실패해도 계산 결과는 살린다" 참조). 호출 1건에 입력 약 4,000~4,800 / 출력 약 2,400 토큰이다.

> 참고: 이전에는 로컬 Ollama(qwen3:14b)로 해석했으나, GPU 가속이 없는 환경에서 해석 1건에
> **40분~1시간**이 걸리고 메모리 부족으로 `llama-server` 가 죽는 일이 잦아 GPT API 로 교체했다
> (같은 작업이 API 로는 약 20초). 로컬 추론으로 되돌릴 생각이라면 이 경험을 먼저 고려할 것.

---

## 작업 시 지켜야 할 것

1. **`saju-engine.js` 의 계산 로직을 수정하지 말 것.** 연주/월주/일주/시주, 지장간, 십신, 대운 계산은 검증 완료. 고칠 것이 있으면 후처리 레이어(`sajuApi.js` / `saju-relations.js`)에서 처리한다.
2. **두 JSON을 가공하거나 다른 스키마로 변환하지 말 것.** 위 스키마 그대로 사용.
3. **`result_original/` 에는 축약하지 말 것.** `result` 키는 `calculateSaju()` 반환값 그대로여야 한다.
4. **같은 판정을 두 곳에 복사하지 말 것.** 과거 삼합·방합이 별도 코드 두 벌이라 방합 쪽만 왕지 검사가 빠지는 버그가 있었다. 지금은 `analyzeGroup()` 하나를 공유한다.
5. **수정 후 `npm test`(smoke + relations)를 돌릴 것.** 특히 관계 판정을 건드렸다면 표 자동 검산이 오탈자를 잡아준다. 해석 레이어를 건드렸다면 `npm run test:llm` 도 돌린다 — **이쪽은 실제 API 를 호출하므로 비용이 든다.**
6. **축약본에 해석용 필드를 추가하면 `report.js` 에도 같이 추가할 것.** 아래 불변식을 지켜야 한다.
7. **해석 지침을 코드에 넣지 말 것.** 톤·구성·금지사항은 전부 `prompts/interpret-system.md` 다. `llmInterpret.js` 는 그 파일을 읽어 나르는 역할만 한다 — 여기에 문장을 한 줄이라도 넣으면 프롬프트를 고쳐도 동작이 안 바뀌는 지점이 생긴다.
8. **`llmInterpret.js` 에서 사주를 계산하지 말 것.** 해석 계층은 `index.js` 나 엔진을 호출하지 않고 축약본만 받는다. 십신·대운 십신처럼 해석에 필요한 값은 이미 축약본에 실려 나가므로(`luck.cycles[].tenGod`), LLM 이나 이 계층이 다시 구할 일이 없다.
9. **해석 실패를 전체 실패로 만들지 말 것.** 지표 계산과 저장이 끝난 뒤에 해석을 부르고, 실패는 안내 문구로 끝낸다. OpenAI 가 죽었다는 이유로 사주 계산 결과를 못 보게 되면 안 된다.
10. **밖으로 나가는 곳을 늘리지 말 것.** 네트워크를 쓰는 파일은 `llmInterpret.js`(CLI)와 `lib/interpretStream.ts`(웹) **두 곳뿐**이다. 더 늘리면 무엇이 어디로 나가는지 몇 파일만 보면 알 수 있다는 성질이 깨진다.
11. **API 키를 코드에 넣지 말 것.** `.env` 의 `OPENAI_API_KEY` 만 쓴다. 로그에 키를 찍지 않는 것도 지킬 것(`loadEnv.requireEnv()` 는 값이 아니라 이름만 노출한다).
12. **웹 결과 화면은 `result/`(축약본)만 렌더링한다.** `result_original/` 의 감사용 필드(원시 인덱스, 보정 내부값, 절기 정밀 타임스탬프)를 화면에 노출하지 않는다. 사용자가 보는 근거와 LLM 이 해석한 근거가 같아야 한다(아래 불변식).
13. **웹에서 계산·축약·저장 로직을 다시 구현하지 말 것.** `lib/` 은 입력 검증과 호출만 한다. 기존 백엔드는 반드시 `lib/legacy.ts` 를 거쳐 부른다 — 직접 `import` 하면 번들러가 `__dirname` 을 바꿔 데이터·프롬프트를 못 찾는다.
14. **파일 경로를 `lib/storage.ts` 밖에서 조립하지 말 것.** DB 로 옮길 때 그 파일만 갈아끼우면 되게 격리해 두었다. `id` 는 경로에 들어가므로 `isValidId()` 를 통과시킨 뒤에만 쓴다.
15. **웹 레이어를 건드렸으면 `npm run test:parity` 를 돌릴 것.** 웹과 CLI 결과가 한 글자라도 어긋나면 어댑터가 무언가를 바꿔치기하고 있다는 뜻이다.

---

## 화면 ⊇ 축약본 불변식

최종 화면은 **지표 + 그 아래 LLM 해석** 형태다(터미널 리포트든 웹 결과 화면이든 같다).
그래서 다음을 지킨다.

> **LLM 은 화면에 표시되지 않은 근거를 인용할 수 없다.**
> 해석에 쓰이는 필드는 축약본에 있으면 리포트에도 반드시 찍혀야 한다.

리포트에만 있고 축약본에 없는 것(UTC 절대시각, 절기 정밀 타임스탬프, 균시차 등 `correction`
세부)은 **해석에 쓰지 않는 감사용 값**이라 이 불변식과 무관하다.
신살 `년지기준` 은 리포트에도 안 찍힌다 — `result_original` 에만 있다.
반대 방향, 즉 축약본에만 있는 해석 필드가 생기면 그때가 깨진 것이다.

현재 리포트가 찍는 해석 필드:

| 필드 | 리포트 표기 |
|---|---|
| `adjacent` | 모든 쌍 관계에 `인접`/`원격`. 기둥 3개 이상이라 `null` 이면 **표기하지 않는다**(인접 여부를 말할 수 없으므로) |
| `transformNote` | 본문에 `*` 를 달고 관계 섹션 끝에 각주로 모아 출력 (`오미합→화*`) |
| `alias` (형) | `축술미 삼형(부분) 지세지형(持勢之刑)`. 단 `자형` 은 type 과 alias 가 같은 말이라 중복 표기하지 않는다 |
| `element` / `centerBranch` / `complete` | `가합 목국(목) 해미 (…, 왕지 묘=X, 2자)` |
| `valid` / `missing` | `— 미성립, 묘 들어오면 완성` |
| 진태양시 시지 변화 | `시지 판정` 줄. **`toLlmSummary.buildTrueSolarNote()` 를 직접 호출**해 축약본의 `trueSolarTimeNote` 와 한 글자도 다르지 않게 한다 — 판정을 두 벌 두지 않는다(위 4번 규칙) |
| `luck.cycles[].tenGod` | 대운 표 각 줄 끝에 십신. `current` 는 머리말에 `천간 십신 정인` |
| 파·해·미성립이 `summary` 에서 빠진 이유 | 리포트는 요약 줄 아래 한 줄로, 축약본은 **`_designNote` 뒷문장**으로 전달. 이건 계산 근거가 아니라 오독 방지 지침이라 새 필드로 빼지 않는다 |
| `fiveElements.percentages` 가 겉오행만 센 값이라는 것 | 위와 같은 방식 — 리포트(`report.js` 3번 오행 섹션)·웹(`FiveElements.tsx` 막대 아래)에 각각 한 줄, 축약본은 **`_designNote` 마지막 문장**. 해석문은 지장간까지 보고 "토 0%지만 통근했다"고 쓰는데, 화면에는 `토 0%` 와 지장간이 따로 떨어져 있어 안내가 없으면 해석이 화면과 싸우는 것처럼 보인다 |

두 번째 줄은 **`_designNote` 는 사실만, 프롬프트는 지시** 로 갈라 둔다.
축약본에는 "지장간은 포함하지 않는다"는 성질만 싣고, 그래서 어떻게 판단하라는
지침(득지와 어긋나면 통근 우선)은 `prompts/interpret-system.md` 의 신강신약 절에 있다 —
같은 문장을 두 곳에 복사하면 프롬프트만 고쳐도 동작이 안 바뀌는 지점이 생긴다(작업규칙 7번).

---

## 결과 스키마 요약

### 전체 결과 (`calculateSaju` 반환값 / `result_original/`)

```
pillars       { year, month, day, time } 각각 stem/branch 인덱스, 이름, 한자,
              오행, 십신, 지장간(여기·중기·정기 + 각 십신)
tenGods       distribution, present, absent
fiveElements  distribution, percentages, strongest, weakest, balance
luck          direction, startAge, currentAge, ageBasis, started,
              chinese/korean, tenGod, startDate/endDate, cycles[8]
              cycles[i] 는 stem/branch 인덱스 + chinese/korean + tenGod + 날짜 범위
dayMaster     천간 인덱스
sajuString    "庚午 壬午 辛亥 甲午"
birthInfo     calendar, lunar, solar, gender, trueSolarTime, correction, utcInstant
solarTerm     sajuYear, monthOrder, currentTerm, currentTermKst, nextTerm, nextTermKst
relations     branches(육합/삼합/방합/충/형/파/해), stems(합/충),
              공망, 십이운성, 신살(일지기준/년지기준), summary, _note
```

### LLM 축약본 (`result/`)

```
meta          name, birthplace, timeUnknown
input         calendar, date, time, gender (+ 음력이면 isLeapMonth, solarDate)
sajuString
dayMaster     "기(己, 토)"
pillars       ganji, stem, branch, animal, stemTenGod, branchTenGod,
              hiddenStems, twelveStage, twelveSinsal
tenGods       distribution, absent
fiveElements  percentages, strongest, weakest, balance
relations     육합/삼합/방합/충/형/파/해/천간합/천간충/공망, summary
sinsal        [{ name, nature, pillar, alias? }]
luck          direction, startAge, currentAge,
              current{ganji, tenGod, range, dates},
              cycles[{range, dates, ganji, tenGod}]
solarTerm     sajuYear, monthOrder, term
trueSolarTimeNote   진태양시 보정이 시지를 바꿨는지 한 줄 요약
_designNote         해석은 상위 계층이 수행하라는 고정 문구
                    + summary 가 합·충·형·공망 4개만 세는 이유(파·해·미성립 제외)
                    + fiveElements.percentages 는 겉오행만 집계한다는 사실(지장간 제외)
```

축약본에서 제거되는 것: 숫자 인덱스(stem/branch), `correction` 세부 수치, `utcInstant`,
절기 정밀 타임스탬프, `relations` 의 내부 키 배열(`pillars`), 신살 `년지기준`,
`cycles` 의 연도·숫자 인덱스, `meta.generatedAt`·`note`.

### 축약해도 절대 지우면 안 되는 것 — 관계 플래그

`relations` 의 각 항목 안에 있는 아래 플래그는 **축약본에도 그대로 남아야 한다.**
해석 강도를 좌우하는 핵심 정보라, 하나라도 빠지면 LLM이 판단할 근거를 잃는다.

| 플래그 | 어디에 | 뜻 |
|---|---|---|
| `valid` | 삼합·방합 | 합이 성립했는지. `false` 면 가합/미성립 |
| `missing` | 삼합·방합 | 빠진 글자. 대운·세운에 이 글자가 오면 합이 완성된다 |
| `hasCenter` | 삼합·방합 | 왕지 포함 여부 (성립 판정의 근거) |
| `complete` | 삼합·방합·형 | 3글자가 다 모였는지 (삼형 부분성립 구분) |
| `adjacent` | 모든 쌍 관계 | 인접 기둥인지 원격인지 — 작용 강도가 다르다 |
| `nature` | 십이신살 | 길/흉 태그 |
| `transform` / `transformNote` | 육합·천간합 | 화(化) 후보 원소와 이설 |
| `contested` | 천간합 | 쟁합/투합 여부 |
| `pillarNames` | 모든 관계 | 어느 기둥끼리인지 |

특히 `valid:false` 항목(가합·미성립)은 **배열에서 빼면 안 된다.** `summary` 집계에서만 제외한다.
이건 방합 판정 버그를 고치면서 어렵게 살려낸 정보라, 축약 과정에서 사라지지 않도록
`relations-test.js` 가 "삼합·방합 플래그 11종이 원본과 완전 일치" 하는지 매번 검사한다.

예시 (실제 출력):
```json
{ "type": "가합", "valid": false, "complete": false, "hasCenter": false,
  "group": "목국", "element": "목", "centerBranch": "묘",
  "members": ["해","미"], "missing": ["묘"],
  "pillarNames": ["시주","일주"], "adjacent": true }
```

### `alias` 필드 (의도된 것)

두 곳에서 "다른 이름"이라는 같은 뜻으로 쓴다. 복사 실수가 아니다.

- `relations.형` — 형의 별칭: `축술미` → `지세지형(持勢之刑)`
- `sinsal` — 신살의 통용명: `연살` → `도화살`, `재살` → `수옥살`

12신살 중 alias 가 있는 건 이 **2개뿐**이고, 있을 때만 필드가 붙는다.
`연살` 만 주면 LLM이 도화살인 줄 모를 수 있어 남겨 둔 것이다.
