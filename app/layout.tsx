import type { Metadata, Viewport } from 'next';
import './globals.css';

/**
 * 카톡 링크 미리보기(OG)에는 **절대 URL** 이 필요하다. 접속 주소가 상황마다 달라지므로
 * (LAN IP / 터널 주소 / 배포 도메인) 환경변수로 받고, 없으면 로컬로 둔다.
 *   .env 또는 .env.local 에:  NEXT_PUBLIC_SITE_URL=https://내주소
 * 이 값이 실제 주소와 다르면 카톡이 미리보기 이미지를 못 불러온다.
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: '사주 계산',
  description: '생년월일시로 사주팔자와 형충회합·대운을 계산하고 해석을 제공합니다.',
  // 카톡 링크로 공유되므로 미리보기 문구를 정돈해 둔다
  openGraph: {
    title: '사주 계산',
    description: '생년월일시로 사주팔자와 형충회합·대운을 계산합니다.',
    type: 'website',
    locale: 'ko_KR',
    siteName: '사주 계산'
  },
  robots: { index: false }   // 결과 URL 이 링크로 돌아다니므로 검색 노출은 막는다
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#f9fafb'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        {/* 프리텐다드 — CSS @import 는 tailwind 확장 뒤로 밀려 무시될 수 있어 link 로 넣는다 */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-dvh antialiased">
        {/* 모바일 우선 — 폰에서 열리는 것이 기본이고 데스크톱에서는 가운데 정렬된 한 컬럼 */}
        <div className="mx-auto w-full max-w-[560px] px-4 pb-16 pt-6 sm:pt-10">{children}</div>
      </body>
    </html>
  );
}
