/**
 * GET /api/admin/export?key=...&format=summary|interpretation — 저장된 결과를 내려받는다
 *
 * **두 파일로 나눠 준다. 둘 다 JSON 이다.**
 *   · `format=summary` (기본) — 축약본. 다시 계산·분석에 쓰는 데이터.
 *   · `format=interpretation`  — 해석문. `### N.` 로 잘라 **항목별 배열**로 담는다.
 *
 * 예전에는 둘을 JSON 하나에 담았는데, 해석문이 통째로 한 문자열에 들어가
 * 어떤 뷰어로 열어도 읽을 수가 없었다. 성격이 다른 두 가지라 처음부터 나눈다.
 *
 * **어느 쪽도 GPT 를 부르지 않는다.** 이미 저장된 파일을 읽어 형식만 바꾼다 —
 * 몇 번을 받아도 과금되지 않는다. 이 라우트가 `lib/interpretStream` 을 임포트하지
 * 않는다는 사실이 그 보장이다(README "밖으로 나가는 곳을 늘리지 말 것").
 *
 * zip 으로 묶지 않는 이유는 예전과 같다 — 새 의존성(archiver 등)을 붙이지 않고,
 * Windows 에서 별도 프로그램 없이 바로 열려야 한다. 그래서 **버튼이 둘**이다.
 *
 * 감사용 원본(result_original)은 넣지 않는다 — 용량이 몇 배이고,
 * 화면·해석의 근거는 축약본이다(README 불변식). 필요하면 railway ssh 로 받는다.
 */

import { exportAll, exportInterpretations } from '@/lib/storage';
import { splitSections, mdToPlainText } from '@/lib/interpretSections';
import { checkAdminKey, keyFromRequest } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const p2 = (n: number) => String(n).padStart(2, '0');

export async function GET(request: Request) {
  const auth = checkAdminKey(keyFromRequest(request));
  if (!auth.ok) return Response.json({ message: auth.message }, { status: auth.status });

  const now = new Date();
  const stamp =
    `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}` +
    `-${p2(now.getHours())}${p2(now.getMinutes())}`;

  const wantInterpretation =
    new URL(request.url).searchParams.get('format') === 'interpretation';

  const [body, korean, ascii] = wantInterpretation
    ? [
        buildInterpretationExport(now),
        `saju-해석-${stamp}.json`,
        `saju-interpretations-${stamp}.json`
      ]
    : [exportAll(), `saju-축약본-${stamp}.json`, `saju-summaries-${stamp}.json`];

  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': disposition(korean, ascii),
      'Cache-Control': 'no-store'
    }
  });
}

/**
 * 해석문 내려받기 본문.
 *
 * `body` 는 **화면에 보이는 글 그대로**이고 마크다운 표시(`**`)만 걷어냈다 —
 * 글자는 하나도 바꾸지 않는다. 항목을 못 자른 건은 `sections` 를 비우고
 * `text` 에 전문을 담아 **글을 잃지 않는다.**
 */
function buildInterpretationExport(now: Date) {
  const items = exportInterpretations().filter((it) => it.interpretation?.trim());

  return {
    exportedAt: now.toISOString(),
    count: items.length,
    results: items.map((it) => {
      const md = it.interpretation as string;
      const sections = splitSections(md);
      return {
        id: it.id,
        name: it.name,
        birthplace: it.birthplace,
        date: it.date,
        time: it.time,
        gender: it.gender,
        sajuString: it.sajuString,
        timeUnknown: it.timeUnknown,
        sections: sections.map((s) => ({
          no: s.no,
          title: s.title,
          body: mdToPlainText(s.body)
        })),
        // 형식이 어긋나 못 자른 경우에만 채운다 (평소에는 null)
        text: sections.length >= 2 ? null : mdToPlainText(md)
      };
    })
  };
}

/**
 * Content-Disposition 조립 — 한글 파일명은 `filename*` 으로만 보낸다.
 *
 * ⚠ HTTP 헤더 값은 ByteString(0~255)이라 **한글을 그대로 넣으면 500 이 난다.**
 * 그래서 `filename=` 에는 ASCII 이름을 두고, 한글은 RFC 5987 방식으로
 * 퍼센트 인코딩해 `filename*=` 에 싣는다. 최신 브라우저는 `filename*` 을
 * 우선하므로 한글 이름으로 저장되고, 못 읽는 환경은 ASCII 이름으로 떨어진다.
 */
function disposition(korean: string, asciiFallback: string): string {
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(korean)}`;
}
