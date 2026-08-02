/**
 * 해석 단독 실행 CLI — 재계산 없이 프롬프트만 바꿔 다시 돌린다
 *
 *   node interpret.js                              result/ 의 가장 최근 축약본으로 해석
 *   node interpret.js result/홍길동_....json        특정 축약본으로 해석
 *   node interpret.js --model gpt-5.6-terra --save  모델 지정 / interpretation/ 에 저장
 *
 * 이 경로가 있어서 프롬프트를 고칠 때마다 사주를 다시 계산할 필요가 없다.
 * result/ 를 계속 파일로 남기는 이유가 이것이다.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const llm = require('./llmInterpret.js');
const { saveInterpretation, RESULT_DIR } = require('./output/saveResult.js');

const ROOT = __dirname;
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

/** result/ 에서 가장 최근 축약본 (파일명 끝 타임스탬프 = 사전순 = 시간순) */
function latestSummaryPath(dir) {
  const d = dir || RESULT_DIR;
  let files;
  try {
    files = fs.readdirSync(d).filter((f) => f.toLowerCase().endsWith('.json'));
  } catch (_) {
    throw new Error(`축약본 폴더가 없습니다: ${rel(d)}`);
  }
  if (!files.length) {
    throw new Error('result/ 에 축약본이 없습니다. 먼저 `node saju.js` 로 계산하세요.');
  }
  files.sort();
  return path.join(d, files[files.length - 1]);
}

function parseArgs(argv) {
  const flag = (f) => argv.includes('--' + f);
  const val = (f, d) => { const i = argv.indexOf('--' + f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const withValue = ['model'];
  const positional = argv.filter((a, i) => {
    if (a.startsWith('--')) return false;
    const prev = argv[i - 1];
    return !(prev && prev.startsWith('--') && withValue.includes(prev.slice(2)));
  });
  return {
    file: positional[0] || null,
    model: val('model', llm.MODEL),
    save: flag('save'),
    help: flag('help') || flag('h')
  };
}

const USAGE = `
사용법: node interpret.js [축약본.json] [옵션]

  인자를 주지 않으면 result/ 의 가장 최근 축약본을 해석합니다.
  계산은 다시 하지 않으므로, 프롬프트만 고쳐 해석을 다시 뽑는 데 쓸 수 있습니다.

옵션
  --model <이름>   사용할 OpenAI 모델 (기본 ${llm.MODEL}, 환경변수 OPENAI_MODEL)
  --save           interpretation/<파일명>.md 로 저장
  --help           이 도움말

주의: 이 명령은 축약본을 OpenAI 로 전송합니다(이름은 제외).
`;

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.help) { console.log(USAGE.trim()); return; }

  const file = a.file ? path.resolve(a.file) : latestSummaryPath();
  const summary = llm.resolveSummary(file);

  console.error(`[interpret] 근거 축약본: ${rel(file)}`);
  if (summary.sajuString) console.error(`[interpret] 대상: ${summary.sajuString}`);

  const line = '═'.repeat(74);
  console.log('\n' + line);
  console.log(`  해석 (${a.model})`);
  console.log(line);

  const res = await llm.requestInterpretation(summary, { model: a.model });
  console.log(res.text + '\n');

  const u = res.usage || {};
  console.log('─'.repeat(74));
  console.log(`  ${res.model} · ${(res.elapsedMs / 1000).toFixed(1)}초` +
    (u.prompt_tokens ? ` · 입력 ${u.prompt_tokens} 토큰` : '') +
    (u.completion_tokens ? ` · 출력 ${u.completion_tokens} 토큰` : ''));

  if (a.save) {
    const base = path.basename(file).replace(/\.json$/i, '');
    console.log(`  저장: ${rel(saveInterpretation(base, res.text, { model: res.model }))}`);
  }
  console.log('');
}

if (require.main === module) {
  main().catch((e) => { console.error('\n오류: ' + e.message); process.exit(1); });
}

module.exports = { latestSummaryPath };
