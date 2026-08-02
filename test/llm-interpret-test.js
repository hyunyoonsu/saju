/**
 * GPT 해석 레이어 테스트 — node test/llm-interpret-test.js
 *
 * smoke-test.js 와 같은 형태(직접 실행, PASS/FAIL 출력, 실패 시 exit 1).
 *
 * ⚠ 이 테스트는 **실제로 OpenAI API 를 호출한다.** 토큰 비용이 발생하므로
 *   `npm test`(smoke + relations)에는 넣지 않았다. 직접 돌릴 때만 실행된다:
 *       node test/llm-interpret-test.js      또는     npm run test:llm
 *
 * 앞부분(①~③)은 호출 없이 검사하고, 실호출은 마지막 ④ 한 번뿐이다.
 * OPENAI_API_KEY 가 없으면 ④ 를 건너뛰고 나머지만 검사한다(CI 에서도 돌게).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const saju = require('../index.js');
const { toLlmSummary } = require('../output/toLlmSummary.js');
const llm = require('../llmInterpret.js');
const { loadEnv } = require('../loadEnv.js');
const { INTERPRETATION_DIR, RESULT_DIR } = require('../output/saveResult.js');

let pass = 0, fail = 0, skip = 0;

function check(label, cond, detail) {
  if (cond) { pass++; console.log(`  PASS  ${label}${detail ? ' — ' + detail : ''}`); }
  else { fail++; console.log(`  FAIL  ${label}${detail ? ' — ' + detail : ''}`); }
}

function skipped(label, why) {
  skip++;
  console.log(`  SKIP  ${label} — ${why}`);
}

async function expectThrow(label, fn, pattern) {
  try {
    await fn();
    check(label, false, '예외가 발생하지 않았습니다');
  } catch (e) {
    check(label, pattern.test(e.message), e.message.split('\n')[0]);
  }
}

/** result/ 의 샘플 축약본. 없으면 즉석에서 하나 만들어 쓴다. */
function pickSampleSummary() {
  let files = [];
  try {
    files = fs.readdirSync(RESULT_DIR).filter((f) => f.toLowerCase().endsWith('.json')).sort();
  } catch (_) { /* 폴더가 아직 없을 수 있다 */ }

  if (files.length) {
    const file = path.join(RESULT_DIR, files[files.length - 1]);
    return { summary: llm.resolveSummary(file), source: `result/${path.basename(file)}` };
  }
  const result = saju.calculateSaju({
    calendar: 'solar', year: 1990, month: 6, day: 15,
    hour: 12, minute: 0, gender: 'M', longitude: 126.9784
  });
  return {
    summary: toLlmSummary(result, { name: '테스트', birthplace: '서울', timeUnknown: false }),
    source: '즉석 생성 (result/ 가 비어 있음)'
  };
}

async function main() {
  await saju.init();

  console.log('\n' + '='.repeat(72));
  console.log('GPT 해석 레이어 테스트');
  console.log('='.repeat(72) + '\n');

  const { summary, source } = pickSampleSummary();
  console.log(`샘플 축약본: ${source}\n`);

  // ① 설정
  console.log('[설정]');
  const envFile = loadEnv();
  check('.env 를 찾았다', !!envFile, envFile || '(못 찾음)');
  check('모델 상수가 지정돼 있다', !!llm.MODEL, llm.MODEL);
  check('시스템 프롬프트 로드', llm.loadSystemPrompt().length > 500, `${llm.loadSystemPrompt().length}자`);
  check('프롬프트 경로가 prompts/ 안', /prompts[\\/]interpret-system\.md$/.test(llm.PROMPT_PATH));

  // ② 메시지 구성 — 지침이 코드로 새지 않는지
  console.log('\n[메시지 구성]');
  const systemPrompt = llm.loadSystemPrompt();
  const msgs = llm.buildMessages(summary, systemPrompt);
  check('메시지 2개(system, user)',
    msgs.length === 2 && msgs[0].role === 'system' && msgs[1].role === 'user');
  check('system 은 프롬프트 원문 그대로', msgs[0].content === systemPrompt);
  // user 에 코드가 만든 지시문이 붙으면 .md 만 고쳐도 동작이 안 바뀌는 지점이 생긴다
  check('user 는 축약본 JSON 만', msgs[1].content.trim().startsWith('{'));
  check('user 본문이 축약본과 동일',
    JSON.stringify(JSON.parse(msgs[1].content)) === JSON.stringify(summary));

  // ③ 개인정보 · 입력 검증
  console.log('\n[개인정보 · 입력 검증]');
  const withName = Object.assign({}, summary, { meta: { name: '홍길동', birthplace: '서울', timeUnknown: false } });
  const stripped = llm.stripPersonalFields(withName);
  check('전송 전 meta.name 제거', stripped.meta.name === undefined);
  check('timeUnknown 은 남긴다 (프롬프트가 직접 참조한다)', stripped.meta.timeUnknown === false);
  check('원본 객체를 변형하지 않는다', withName.meta.name === '홍길동');
  check('나머지 해석 데이터는 그대로',
    JSON.stringify(stripped.pillars) === JSON.stringify(withName.pillars));

  await expectThrow('pillars 없는 객체 차단',
    async () => llm.resolveSummary({ foo: 1 }), /축약본이 아닙니다/);
  await expectThrow('result_original 원본을 넣으면 막는다',
    async () => llm.resolveSummary({ meta: {}, input: {}, result: { pillars: {} } }), /원본입니다/);
  await expectThrow('없는 파일 경로는 안내와 함께 실패',
    async () => llm.resolveSummary(path.join(__dirname, 'nope.json')), /읽을 수 없습니다/);

  // ④ 실제 API 호출 — 여기서만 돈이 든다
  console.log('\n[실제 API 호출]');
  if (!process.env.OPENAI_API_KEY) {
    skipped('OpenAI 호출', 'OPENAI_API_KEY 가 없습니다');
  } else {
    console.log(`  호출 중… (${llm.MODEL}, 수십 초 걸릴 수 있습니다)`);
    const started = Date.now();
    const res = await llm.requestInterpretation(summary);
    const sec = ((Date.now() - started) / 1000).toFixed(1);

    check('해석 텍스트를 받았다', typeof res.text === 'string' && res.text.length > 200,
      `${res.text.length}자 · ${sec}초`);
    check('정상 종료 (잘리지 않음)', res.finishReason === 'stop', `finish_reason: ${res.finishReason}`);
    check('사용량이 실려 온다', !!(res.usage && res.usage.prompt_tokens),
      res.usage ? `입력 ${res.usage.prompt_tokens} · 출력 ${res.usage.completion_tokens} 토큰` : '');

    // 프롬프트가 요구한 9개 항목 중 앞쪽 몇 개가 실제로 나왔는지 — 프롬프트가 먹히는지 확인
    const hasSections = ['총평', '용신', '성격'].filter((k) => res.text.includes(k));
    check('프롬프트의 출력 구성을 따랐다', hasSections.length >= 2, `발견: ${hasSections.join(', ')}`);

    // 공개 시그니처도 확인 — interpretSaju(축약본) → string
    check('interpretSaju 가 문자열을 반환한다', typeof (await llm.interpretSaju(summary)) === 'string');

    console.log('\n  ── 해석 앞부분 미리보기 ──');
    console.log('  ' + res.text.split('\n').slice(0, 6).join('\n  '));
  }

  console.log('\n' + '='.repeat(72));
  console.log(fail === 0
    ? `전체 통과 (${pass}건${skip ? `, 건너뜀 ${skip}건` : ''})`
    : `실패 ${fail}건 / 전체 ${pass + fail}건`);
  console.log('='.repeat(72) + '\n');
  if (fail) process.exit(1);
}

main().catch((e) => { console.error('\n오류: ' + e.message); process.exit(1); });
