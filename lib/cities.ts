/**
 * 출생지 목록 — 진태양시 보정용 경도
 *
 * 위도는 넣지 않는다. 태양 남중 시각은 경도와 균시차로만 정해지므로 사주 계산에
 * 위도가 필요 없다(README "위도는 쓰지 않는다" — 누락이 아니라 의도).
 *
 * ⚠ TODO: 사용자가 55개 도시 목록을 별도로 전달할 예정.
 *   아래는 그때까지 쓰는 placeholder 다. 목록을 받으면 CITIES 배열만 갈아끼우면 되고
 *   이 파일을 쓰는 쪽(폼·API)은 고칠 필요가 없다.
 *   경도는 소수점 4자리로 통일할 것. 기존 CLI(`saju.js`)의 69개 목록과 값이
 *   어긋나면 같은 입력에 다른 결과가 나오므로, 겹치는 도시는 값을 맞출 것.
 */

export interface City {
  name: string;
  longitude: number;
  region: string;
}

/** placeholder — 기존 saju.js 의 값과 동일하게 맞춰 둔 것들 */
export const CITIES: City[] = [
  { name: '서울', longitude: 126.9784, region: '광역시' },
  { name: '부산', longitude: 129.0300, region: '광역시' },
  { name: '대구', longitude: 128.5911, region: '광역시' },
  { name: '인천', longitude: 126.7052, region: '광역시' },
  { name: '광주', longitude: 126.9156, region: '광역시' },
  { name: '대전', longitude: 127.3849, region: '광역시' },
  { name: '울산', longitude: 129.3167, region: '광역시' },
  { name: '세종', longitude: 127.2922, region: '광역시' },
  { name: '수원', longitude: 127.0089, region: '경기' },
  { name: '성남', longitude: 127.1378, region: '경기' },
  { name: '고양', longitude: 126.8350, region: '경기' },
  { name: '춘천', longitude: 127.7342, region: '강원' },
  { name: '강릉', longitude: 128.8724, region: '강원' },
  { name: '청주', longitude: 127.4897, region: '충북' },
  { name: '천안', longitude: 127.1522, region: '충남' },
  { name: '전주', longitude: 127.1489, region: '전북' },
  { name: '목포', longitude: 126.3918, region: '전남' },
  { name: '여수', longitude: 127.6621, region: '전남' },
  { name: '포항', longitude: 129.3648, region: '경북' },
  { name: '안동', longitude: 128.7227, region: '경북' },
  { name: '창원', longitude: 128.6811, region: '경남' },
  { name: '진주', longitude: 128.0847, region: '경남' },
  { name: '제주', longitude: 126.5219, region: '제주' }
];

export const DEFAULT_CITY = '서울';

/** 국내 경도 범위 — 이 밖의 값은 받지 않는다(엔진의 표준시 이력이 한국 기준이다) */
export const LONGITUDE_RANGE = { min: 124, max: 132 } as const;

/**
 * 도시명 → 경도. 목록에 없으면 null (호출부가 400 을 내도록).
 * 임의로 서울로 대체하지 않는다 — 조용히 다른 지역으로 계산하면
 * 시진 경계 근처에서 시주가 통째로 달라진다.
 */
export function getLongitude(cityName: string): number | null {
  if (!cityName) return null;
  const q = String(cityName).trim();
  const hit = CITIES.find((c) => c.name === q);
  return hit ? hit.longitude : null;
}

/** 지역별로 묶은 목록 — 드롭다운 그룹 표시용 */
export function citiesByRegion(): { region: string; cities: City[] }[] {
  const order: string[] = [];
  const map = new Map<string, City[]>();
  for (const c of CITIES) {
    if (!map.has(c.region)) { map.set(c.region, []); order.push(c.region); }
    map.get(c.region)!.push(c);
  }
  return order.map((region) => ({ region, cities: map.get(region)! }));
}
