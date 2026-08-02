/**
 * Next.js 설정
 *
 * 확장자가 .mjs 인 것은 의도다 — package.json 에 "type": "module" 을 넣으면
 * 기존 CommonJS 파일(core/ · output/ · index.js · saju.js …)이 전부 깨지므로
 * 절대 넣지 않는다. .mjs 는 package.json 의 type 과 무관하게 ESM 으로 읽힌다.
 */

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 기존 CJS 모듈(core/ · output/ · llmInterpret.js)은 번들에 넣지 않고
  // 런타임에 require 한다. 자세한 이유는 lib/legacy.ts 주석 참조 —
  // 요약하면 그 파일들이 __dirname 으로 data/ · prompts/ 경로를 잡기 때문이다.
  serverExternalPackages: ['openai'],

  outputFileTracingIncludes: {
    // 배포 시 엔진이 읽는 데이터 파일이 빠지지 않게 한다
    '/api/**': ['./data/**', './core/**', './output/**', './prompts/**']
  }
};

export default nextConfig;
