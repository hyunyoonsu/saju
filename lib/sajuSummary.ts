/**
 * 축약본(result/*.json) 타입 정의 — 화면이 읽는 데이터의 계약서
 *
 * [왜 필요한가]
 *   결과 화면은 이 데이터를 그대로 렌더링한다. 예전에는 `summary: any` 로 받아서
 *   `fiveElements.percentage`(s 빠짐) 같은 오타를 아무도 잡아 주지 못했다 —
 *   빌드는 성공하고 화면만 빈칸이 되어, 배포 후에야 알게 된다.
 *   특히 관계 플래그(valid·missing·hasCenter·adjacent …)는 하나만 잘못 읽어도
 *   "성립하지 않은 합"을 성립한 것처럼 보여줄 수 있어 위험하다.
 *
 * [이 파일의 출처]
 *   `output/toLlmSummary.js` 가 만드는 모양을 그대로 옮긴 것이다.
 *   **그쪽을 고치면 여기도 같이 고쳐야 한다.** 어긋나면 타입 검사에서 드러난다.
 *   (엔진은 CommonJS 라 타입이 자동으로 흘러오지 않는다 — lib/legacy.ts 주석 참조)
 *
 * [느슨하게 둔 곳]
 *   십신·간지 이름 같은 문자열은 `string` 이다. 리터럴 유니온으로 좁히면
 *   엔진이 표기를 조금 바꿀 때마다 화면이 컴파일 실패한다 — 이름은 표시용이라
 *   그 정도 결합은 손해다. 반면 **구조와 플래그는 엄격하게** 잡았다.
 */

/** 오행 */
export type ElementName = '목' | '화' | '토' | '금' | '수';

/** 기둥 4개의 키 */
export type PillarKey = 'year' | 'month' | 'day' | 'time';

/** 지장간 한 칸 — 여기/중기/정기 */
export interface HiddenStem {
  role: string;      // '여기' | '중기' | '정기'
  stem: string;      // '무(토)'
  tenGod: string;    // '겁재'
}

/** 기둥 하나 */
export interface SummaryPillar {
  ganji: string;              // '辛巳'
  stem: string;               // '신(금)'
  branch: string;             // '사(화)'
  animal?: string;            // 연주에만 있다
  stemTenGod: string;
  branchTenGod: string;
  hiddenStems: HiddenStem[];
  twelveStage: string | null;   // 십이운성
  twelveSinsal: string | null;  // 십이신살 (일지기준)
}

/**
 * 형충회합 항목 하나.
 *
 * 종류마다 붙는 필드가 달라서 대부분 optional 이다.
 * ⚠ `valid`·`missing`·`hasCenter`·`complete`·`adjacent` 는 **해석 강도를 좌우하는
 * 핵심 플래그**다(README "축약해도 절대 지우면 안 되는 것"). 지우지 말 것.
 */
export interface RelationEntry {
  type?: string;              // '삼합' | '가합' | '미성립' | '삼형' …
  name?: string;              // 형의 이름: '축술미'
  alias?: string;             // 별칭: '지세지형(持勢之刑)'
  pair?: string[];            // 두 글자 관계: ['을','신']
  members?: string[];         // 세 글자 관계: ['해','미']
  missing?: string[];         // 빠진 글자 — 대운·세운에 들어오면 완성
  group?: string;             // '목국' | '화방'
  element?: ElementName;
  centerBranch?: string;      // 왕지
  valid?: boolean;            // false 면 아직 성립하지 않은 관계
  complete?: boolean;         // 3글자가 다 모였는지
  hasCenter?: boolean;        // 왕지 포함 여부
  adjacent?: boolean | null;  // null = 기둥 3개 이상이라 인접 여부를 말할 수 없다
  transform?: string;         // 화(化) 후보 오행
  transformNote?: string;     // 유파 이설 — 화면에서 각주로 표시
  contested?: boolean;        // 쟁합/투합
  pillarNames?: string[];     // ['월주','일주']
}

/** 지지 관계 — 화면에서 "성립 / 미성립" 으로 갈라 보여 주는 대상 */
export const BRANCH_RELATION_KINDS = ['육합', '삼합', '방합', '충', '형'] as const;
/** 천간 관계 */
export const STEM_RELATION_KINDS = ['천간합', '천간충'] as const;
/** 유파 편차로 summary 집계에서 빠지는 것 — 성립한 관계와 섞어 보여주지 않는다 */
export const EXCLUDED_RELATION_KINDS = ['파', '해'] as const;

export type BranchRelationKind = (typeof BRANCH_RELATION_KINDS)[number];
export type StemRelationKind = (typeof STEM_RELATION_KINDS)[number];
export type ExcludedRelationKind = (typeof EXCLUDED_RELATION_KINDS)[number];
export type RelationKind = BranchRelationKind | StemRelationKind | ExcludedRelationKind;

export interface Gongmang {
  '순': string;          // '갑인순'
  '글자': string[];      // ['자','축']
  '해당기둥': string[];  // 비어 있을 수 있다
}

/** 합·충·형·공망 4개만 센다 (파·해와 valid:false 는 제외 — 유파 편차) */
export interface RelationsCount {
  '합': number;
  '충': number;
  '형': number;
  '공망': number;
}

export type SummaryRelations = { [K in RelationKind]: RelationEntry[] } & {
  '공망': Gongmang | null;
  summary: RelationsCount;
};

export interface SinsalEntry {
  name: string;
  nature: '길' | '흉';
  pillar: string;
  alias?: string;        // '연살' → '도화살' 처럼 통용명이 있을 때만
}

export interface LuckCycle {
  range: string;         // '15-24세'
  dates: string;         // '2016-10-23~2026-10-22'  ← 대운 전환은 생일 기준
  ganji: string;         // '병신'
  tenGod?: string;
}

export interface LuckCurrent {
  ganji: string;
  tenGod?: string;
  range: string;         // '15~24세'
  dates: string;
}

export interface SummaryLuck {
  direction: string;     // '순행' | '역행'
  startAge: number;
  currentAge: number;    // 만 나이 (sajuApi 에서 보정된 값)
  current?: LuckCurrent;
  cycles: LuckCycle[];
}

export interface SummaryMeta {
  name: string | null;
  birthplace: string | null;
  timeUnknown: boolean;  // true 면 시주는 근거 없음 (정오 가정)
}

export interface SummaryInput {
  calendar: 'solar' | 'lunar';
  date: string;          // 'YYYY-MM-DD'
  time: string;          // 'HH:MM' | '미상'
  gender: 'M' | 'F';
  isLeapMonth?: boolean; // 음력일 때만
  solarDate?: string;    // 음력일 때 환산된 양력
}

export interface SummaryTenGods {
  distribution: Record<string, number>;
  absent: string[];      // 원국에 없는 십신 — 해석에 반드시 반영된다
}

export interface SummaryFiveElements {
  percentages: Record<ElementName, number>;
  strongest: ElementName;
  weakest: ElementName;
  balance: number;
}

export interface SummarySolarTerm {
  sajuYear: number;      // 입춘 기준 연도
  monthOrder: number;
  term: string;          // 월지 판정 절기
}

/** 축약본 전체 — result/{id}.json 의 내용 */
export interface SajuSummary {
  meta: SummaryMeta;
  input: SummaryInput;
  sajuString: string;               // '辛巳 戊戌 己未 乙亥'
  dayMaster: string;                // '기(己, 토)'
  pillars: Partial<Record<PillarKey, SummaryPillar>>;
  tenGods: SummaryTenGods;
  fiveElements: SummaryFiveElements;
  relations: SummaryRelations;
  sinsal: SinsalEntry[];
  luck: SummaryLuck;
  solarTerm: SummarySolarTerm;
  trueSolarTimeNote: string;        // 진태양시 보정이 시지를 바꿨는지
  _designNote: string;              // 해석은 상위 계층이 하라는 고정 문구
}
