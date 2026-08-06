/**
 * 해석문을 `### N. 제목` 으로 아홉 항목으로 자른다 — 화면과 내려받기가 **함께 쓴다.**
 *
 * [왜 lib 에 있는가]
 *   같은 판정이 두 벌 생기면 화면과 파일이 갈라진다(README 작업규칙 4번).
 *   `components/result/InterpretSections.tsx`(화면)와 `app/api/admin/export`(내려받기)가
 *   이 파일 하나를 부른다. 노드 API 를 쓰지 않아 클라이언트에서도 그대로 임포트된다.
 *
 * [형식이 어긋나도 글은 잃지 않는다]
 *   `splitSections()` 가 빈 배열이나 1개를 돌려주면 호출부가 전문을 그대로 쓰면 된다.
 *   프롬프트가 형식을 보장하지만 LLM 출력이라 절대적이지 않다.
 */

export interface Section {
  no: number;
  title: string;
  body: string;
}

/** `### 1. 총평` 형식의 제목 줄 — 번호와 마침표까지 있어야 항목으로 인정한다 */
const HEADING = /^###\s+(\d+)\.\s*(.+?)\s*$/;

export function splitSections(md: string): Section[] {
  const out: Section[] = [];
  let cur: Section | null = null;
  let buf: string[] = [];

  const flush = () => {
    if (cur) out.push({ ...cur, body: buf.join('\n').trim() });
    buf = [];
  };

  for (const line of md.split(/\r?\n/)) {
    const m = HEADING.exec(line);
    if (m) {
      flush();
      cur = { no: Number(m[1]), title: m[2], body: '' };
    } else if (cur) {
      buf.push(line);
    }
    // 첫 제목 이전의 머리말은 버린다 — 프롬프트가 그런 글을 쓰지 말라고 지시한다
  }
  flush();

  return out;
}

/**
 * 마크다운 표시를 벗겨 평문으로.
 * 내려받은 JSON 을 어떤 뷰어로 열어도 `**` 가 섞여 보이지 않게 한다 —
 * **글자는 하나도 바꾸지 않고 표시 기호만 걷어낸다.**
 */
export function mdToPlainText(md: string): string {
  const lines = md.split(/\r?\n/).map((line) => {
    const l = line.replace(/\s+$/, '');            // 줄 끝 공백(마크다운 줄바꿈 표시)

    const heading = /^#{1,6}\s+(.*)$/.exec(l);
    if (heading) return inline(heading[1]);

    // 목록·인용은 지금 출력에 나오지 않지만, 나와도 깨지지 않게 처리해 둔다
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(l);
    if (bullet) return `· ${inline(bullet[1])}`;

    const quote = /^\s*>\s?(.*)$/.exec(l);
    if (quote) return inline(quote[1]);

    return inline(l);
  });

  // 빈 줄이 두 줄 이상 이어지면 하나로 줄인다
  const compact: string[] = [];
  for (const l of lines) {
    if (l === '' && compact[compact.length - 1] === '') continue;
    compact.push(l);
  }

  return compact.join('\n').trim();
}

/** 줄 안쪽의 강조·코드 표시를 벗긴다 */
function inline(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*]+?)\*/g, '$1$2')
    .replace(/`([^`]+?)`/g, '$1');
}
