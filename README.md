# Brain Health MVP

시니어 기관(노인복지관·보건소·주간보호센터 등)의 담당자가 회원의 인지·신체 기능을 평가하고, 규칙 기반으로 운동 프로그램을 추천·승인하고, 사전·사후 성과를 통계로 정리하는 웹 서비스입니다. PC와 태블릿 브라우저에서 사용합니다.

- 기준 문서: [Docs/프로젝트개발명세서.md](Docs/프로젝트개발명세서.md), [Docs/프로젝트개발계획서.md](Docs/프로젝트개발계획서.md)
- 외부 생성형 AI(ChatGPT 등)는 호출하지 않습니다. 채점·분석·추천·통계는 모두 서버의 TypeScript 엔진이 계산합니다 (`npm run check:no-llm`으로 검사).
- 결과는 건강증진 프로그램 운영용 참고 자료이며 진단이 아닙니다.

## 기술 구성

| 영역 | 사용 기술 |
|---|---|
| 앱 | Next.js 15 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS 4 |
| DB·인증·파일 | Supabase (Postgres + RLS, Auth, Storage `org-assets`) |
| 엔진 | `lib/engines/` 채점·분석·추천·통계 (순수 TypeScript, 골든 테스트) |
| PDF | `@react-pdf/renderer` + 나눔고딕 (OFL, `lib/pdf/fonts`) |
| 배포 | Vercel (서울 리전 `icn1`, `vercel.json`) |
| 테스트 | Vitest |

## 0. 로컬 모드로 바로 실행 (DB 연동 전 임시)

Supabase 없이 이 PC에서만 로그인·사용해 볼 수 있습니다. `.env.local`에 다음을 넣고 실행합니다.

```
LOCAL_MODE=true
ALLOW_DRAFT_STANDARDS=true
```

```bash
npm install
npm run dev        # http://localhost:3000
```

- 첫 실행 때 `.local-data/db.json`을 만들고 마이그레이션 SQL의 마스터 데이터와 데모 데이터(`npm run seed:demo`와 같은 내용)를 넣습니다.
- 로그인 계정 (비밀번호: `DEMO_PASSWORD`, 비우면 `demo1234!`)
  - 시스템 관리자 `admin@local.test`
  - 기관 관리자 `demo-admin@example.com`
  - 담당자 `demo-staff@example.com`
- 강사 가입(`/signup/instructor`)은 이메일로만 됩니다 (카카오 로그인은 Supabase 연동 후 사용).
- 기관 가입 신청도 이메일 인증 없이 바로 됩니다 (승인은 시스템 관리자 계정으로).
- 구현: `lib/local/`가 Supabase 클라이언트를 대신합니다 (쿼리, RLS 정책, 유니크 제약, 감사로그·가입 트리거, 로고 파일 저장). `lib/supabase/server.ts`, `lib/supabase/admin.ts`, `middleware.ts`가 `LOCAL_MODE`일 때 이쪽으로 연결합니다.
- 초기화: dev 서버를 끄고 `.local-data` 폴더를 지운 뒤 다시 실행합니다.
- 데이터는 이 PC에만 저장됩니다. Vercel 배포 환경에서는 데모 모드(아래)가 아니면 `LOCAL_MODE`가 무시됩니다. DB를 연동하면 `LOCAL_MODE`를 지우고 아래 1·2단계를 따릅니다.

### 데모 모드 배포 (화면 확인용, 임시)

DB 없이 Vercel에 올려 화면을 둘러볼 수 있게 합니다. Vercel **Production** 환경변수에 `LOCAL_MODE=true`, `DEMO_MODE=true`, `ALLOW_DRAFT_STANDARDS=true`를 넣고 배포합니다.

- 빌드할 때 `scripts/build-demo-data.mjs`가 가상 데이터(`.demo/db.json`)를 한 번 만들어 배포에 넣고, 서버는 이 데이터를 임시 폴더(`/tmp`)에 복사해 씁니다. 로그인 계정은 로컬 모드와 같습니다 (로그인 화면에 표시).
- **입력한 내용은 오래 남지 않습니다.** 서버가 다시 시작되거나 새로 배포하면 처음 데이터로 돌아가고, 서버가 여러 대 뜨면 저장한 내용이 어떤 요청에서는 보이지 않을 수 있습니다 (서버마다 따로 저장).
- 주소를 아는 사람은 누구나 데모 계정으로 들어올 수 있습니다. **실제 회원 정보를 넣지 마세요.** 접속을 제한하려면 Vercel **Settings > Deployment Protection**을 켭니다.
- 실제 운영으로 바꿀 때는 `LOCAL_MODE`·`DEMO_MODE`를 지우고 Supabase 환경변수를 넣은 뒤 `ALLOW_DRAFT_STANDARDS=false`로 다시 배포합니다.

## 1. Supabase 프로젝트 만들기

1. [supabase.com](https://supabase.com)에서 새 프로젝트를 만듭니다. 리전은 **Northeast Asia (Seoul)** 을 고릅니다.
2. **SQL Editor**에서 아래 파일을 **순서대로** 하나씩 열어 실행합니다.
   1. `supabase/migrations/20261205000001_init_schema.sql`: 테이블 20개
   2. `supabase/migrations/20261205000002_security.sql`: RLS 정책, 감사 로그 트리거, 가입 트리거, Storage 버킷
   3. `supabase/migrations/20261205000003_master_data.sql`: 평가 항목, 참고 기준, 운동 42종, 추천 규칙 (모두 **초안(draft)**)
   4. `supabase/migrations/20261205000004_grants.sql`: 로그인 사용자·서버 키의 테이블 권한 (없으면 `permission denied for table` 오류)
   5. `supabase/migrations/20261219000005_memberships.sql`: 강사 직접 가입(이메일·카카오), 한 강사의 여러 기관 소속(`memberships`), 기관 전환
   6. `supabase/migrations/20261219000006_org_admin_crud.sql`: 시스템 관리자의 기관 등록·삭제 (데이터가 있는 기관은 삭제 거부)
   7. `supabase/migrations/20261219000007_org_contact_name.sql`: 기관 담당자 성명 (`organizations.contact_name`)

   Supabase CLI를 쓴다면 `supabase link --project-ref <ref>` 후 `supabase db push`로 한 번에 적용해도 됩니다.
3. **Authentication > URL Configuration**에서 Site URL을 앱 주소로 설정합니다 (로컬 `http://localhost:3000`, 배포 후 Vercel 주소). 로컬과 배포 주소를 함께 쓰려면 **Redirect URLs**에 `http://localhost:3000/**`와 배포 주소 `/**`를 추가합니다 (카카오 로그인 후 돌아오는 `/auth/callback`).
4. **Authentication > Sign In / Providers > Email**에서 **Confirm email을 끕니다.** 강사와 기관은 가입 즉시 로그인되고, 시스템 관리자의 기관 배정·승인을 거쳐야 기능을 쓸 수 있습니다.
5. **Project Settings > API**에서 Project URL, `anon` 키, `service_role` 키를 확인합니다.

### 카카오 로그인 설정

1. [Kakao Developers](https://developers.kakao.com)에서 애플리케이션을 만듭니다.
2. **카카오 로그인**을 활성화하고 Redirect URI에 `https://<project-ref>.supabase.co/auth/v1/callback`을 등록합니다.
3. **동의항목**에서 닉네임과 카카오계정(이메일)을 설정합니다. 이메일 동의항목은 비즈 앱(개인 개발자 비즈 앱 포함)으로 전환해야 쓸 수 있습니다.
4. **보안**에서 Client Secret을 만들고 활성화합니다.
5. Supabase **Authentication > Sign In / Providers > Kakao**를 켜고 REST API 키(Client ID)와 Client Secret을 넣습니다. 이메일을 받지 못하는 경우 **Allow users without an email**을 켭니다.

처음 카카오로 들어온 사람은 소속 없는 강사 계정이 되고(가입 트리거), 시스템 관리자가 `/admin/users`에서 기관을 배정합니다. 로컬 모드에서는 카카오 로그인을 쓸 수 없습니다.

### 시스템 관리자 만들기 (최초 1회)

시스템 관리자는 화면에서 가입할 수 없습니다. 기관 가입 승인, 기준·운동·규칙 관리를 맡습니다.

1. **Authentication > Users > Add user**로 관리자 이메일과 비밀번호를 만듭니다 (Auto Confirm 선택).
2. SQL Editor에서 실행합니다 (이메일과 이름만 바꾸세요).

```sql
insert into public.users (id, role, name, email)
select id, 'system_admin', '시스템 관리자', email
from auth.users
where email = 'admin@your-domain.example';
```

## 2. 로컬 실행

필요: Node.js 20 이상

```bash
npm install
cp .env.example .env.local   # Windows PowerShell: Copy-Item .env.example .env.local
```

`.env.local`을 채웁니다.

| 변수 | 값 | 비고 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | 브라우저 공개 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` 키 | 브라우저 공개 (RLS로 보호) |
| `SUPABASE_SERVICE_ROLE_KEY` | `service_role` 키 | **서버 전용. 절대 `NEXT_PUBLIC_`을 붙이지 않습니다.** 비밀번호 초기화·데모 데이터에만 사용 |
| `ALLOW_DRAFT_STANDARDS` | 개발 `true` / 운영 `false` | 전문가 승인 전 기준·규칙·콘텐츠 사용 여부 |
| `DEMO_PASSWORD` | (선택) | 데모 계정 비밀번호 |

```bash
npm run dev        # http://localhost:3000
```

### 데모 데이터 (선택, 개발 DB에서만)

```bash
npm run seed:demo
```

승인된 가상 기관 1곳, 기관 관리자(`demo-admin@example.com`)·담당자(`demo-staff@example.com`) 계정, 가상 회원 10명, 12주 프로그램, 사전·사후 평가와 분석 결과, 출석·운동 기록을 만듭니다. 비밀번호는 실행 결과에 한 번 표시됩니다. 운영 DB에서는 실행하지 마세요.

## 3. 사용 흐름

1. 기관: 시스템 관리자가 `/admin/organizations`(기관 관리)에서 **직접 등록·수정·삭제**하거나, 기관이 `/signup`에서 **기관 가입 신청** → 시스템 관리자가 승인
   - 회원·평가 등 데이터가 있는 기관은 삭제되지 않습니다 (이용 중지로 처리). 삭제하면 배정된 소속도 함께 해제됩니다.
2. 강사가 `/signup/instructor`에서 **카카오 또는 이메일로 가입** → 시스템 관리자가 `/admin/users`에서 파견 기관과 권한(담당강사·기관관리자)을 배정
   - 한 강사를 여러 기관에 배정할 수 있습니다. 강사는 사이드바의 기관 선택으로 작업 기관을 바꾸며, 화면에는 지금 기관의 데이터만 보입니다.
   - 비밀번호 찾기 기능은 없습니다. 시스템 관리자가 `/admin/users`에서 새 비밀번호를 입력하거나 임시 비밀번호를 만들어 초기화합니다 (이메일 가입 계정만).
   - 계정 비활성화, 소속 해제·권한 변경도 시스템 관리자만 합니다. 기관 관리자는 `/organization`에서 소속 강사 목록만 봅니다.
3. 기관 관리자: `/organization`에서 기관 정보 수정, 로고 업로드
3. 담당자: 회원 등록 → 개인정보·민감정보 동의 기록 → 건강정보 입력
4. 평가 입력 (MoCA/CIST, 악력, 5회 의자 일어서기, 4m 보행, TUG, SPPB 균형, 이중과제) → 자동 계산·분석 (기능 유형 A–D, 관리 우선순위, 안전 플래그)
   - MoCA는 **평가지 사진 OCR**로 영역별 점수·총점을 채울 수 있습니다 (아래 "MoCA 평가지 OCR" 참고).
5. 운동 계획: 규칙 기반 추천 → 담당자 수정·승인 → PDF 출력
6. 프로그램: 참여자 등록, 출석·운동 수행 기록 → 사후평가 → `/statistics`에서 대응표본 통계 (dz, 95% CI, Paired t, Wilcoxon), CSV·성과보고서 PDF

### MoCA 평가지 OCR

- 평가 입력 화면의 MoCA 항목에서 **평가지 파일 업로드**(저장된 사진·스캔 이미지), **카메라로 촬영**(태블릿), 영역에 **끌어다 놓기**, 화면 캡처 **Ctrl+V 붙여넣기** 중 하나로 이미지나 PDF를 넣으면 곧바로 OCR이 시작됩니다. PDF(스캔본 포함)는 브라우저 안에서 첫 페이지를 이미지로 바꿔 읽습니다(pdf.js). 여러 쪽이면 첫 페이지만 읽고 안내하며, 암호가 걸린 PDF는 읽지 못합니다.
- 사진은 **브라우저 안에서만** 처리합니다 (Tesseract.js). 서버로 보내거나 저장하지 않으며, OCR 엔진·언어 데이터도 앱이 직접 제공해 외부 요청이 없습니다 (`public/ocr`, `npm install`·`dev`·`build` 때 `scripts/copy-ocr-assets.mjs`가 복사).
- 평가지 오른쪽의 `점수/만점` 칸을 위에서 아래로 읽어 시공간·집행(5), 이름대기(3), 주의력(6), 언어(3), 추상력(2), 지연회상(5), 지남력(6), 총점(30)에 맞춥니다 (`lib/moca.ts`).
- 읽은 값은 입력칸에 주황색 테두리로 표시해 채우고, 읽지 못한 칸은 비워 둡니다. 담당자가 사진과 대조한 뒤 **확인 체크를 해야 저장**됩니다 (`protocol.input_method = "ocr"`, `ocr_confirmed = true` 기록).
- 영역 점수를 모두 입력하면 총점 = 합계(+교육 보정 1점)인지 서버에서 검사합니다.
- 손글씨 인식은 틀릴 수 있습니다. 사진은 평가지가 화면에 꽉 차고 기울지 않게, 밝은 곳에서 찍으면 잘 읽힙니다.

## 4. Vercel 배포

1. 이 폴더를 GitHub 저장소에 올리고 Vercel에서 Import 합니다 (Framework: Next.js, 설정 변경 불필요).
2. **Settings > Environment Variables**에 `.env.local`과 같은 값을 넣습니다. Production은 `ALLOW_DRAFT_STANDARDS=false`로 둡니다.
   - `false`이면 승인된 기준·규칙·운동만 사용하므로, 시스템 관리자가 `/admin/standards`, `/admin/rules`, `/admin/exercises`에서 전문가 검토를 마친 항목을 **승인**해야 분석·추천이 동작합니다.
3. 함수 리전은 `vercel.json`에서 서울(`icn1`)로 지정되어 있습니다 (Supabase 서울 리전과 같은 지역).
4. 배포 주소를 Supabase의 Site URL에 반영합니다.
5. (권장) **Settings > Advanced > Skew Protection**을 켭니다. 배포 직전에 열어 둔 화면에서 저장해도 이전 배포의 서버 코드로 처리되어, 배포 순간의 저장 오류를 줄여 줍니다.

### 폰·태블릿에 앱으로 설치 (PWA)

배포 주소(https)를 폰이나 태블릿 브라우저로 열고 설치하면 홈 화면 아이콘으로 주소창 없이 앱처럼 열립니다. 별도 앱스토어 등록은 필요 없습니다.

- **안드로이드(Chrome·삼성 인터넷)·PC(Chrome·Edge)**: 사이드바(작은 화면은 상단)나 로그인 화면의 **앱으로 설치** 버튼, 또는 브라우저 메뉴의 "앱 설치"/"홈 화면에 추가".
- **아이폰·아이패드(Safari)**: **앱 설치** 버튼을 누르면 방법이 나옵니다 — 공유 버튼 → 홈 화면에 추가 → 추가.
- 설치 정보는 `app/manifest.ts`, 서비스 워커는 `app/sw.js/route.ts`, 아이콘은 `public/icons`(다시 만들기: `node scripts/make-icons.mjs`)에 있습니다.
- **개인정보**: 회원·평가 화면, API, PDF·CSV는 기기에 저장(캐시)하지 않고 항상 서버에서 받습니다. 기기에는 아이콘·화면 파일·OCR 엔진 같은 공용 파일만 저장되며, 인터넷이 끊기면 "연결되어 있지 않습니다" 안내만 보입니다.
- 서비스 워커는 https(또는 이 PC의 `localhost`)에서만 동작합니다. 같은 와이파이의 폰에서 `http://PC주소:3000`으로 열면 화면은 쓸 수 있지만 설치는 되지 않으므로, 설치 시험은 Vercel 배포 주소로 합니다.

### 새 배포 자동 반영

- 빌드할 때 `package.json`의 `version`과 배포 식별자(커밋 + 빌드 시각, `next.config.ts`)가 앱에 기록되고, `/api/version`이 지금 서비스 중인 배포의 정보를 알려 줍니다. 사이드바 아래에 현재 버전(`v0.1.0 (abc1234)`)이 표시됩니다.
- 열려 있는 화면은 5분마다, 그리고 탭으로 돌아오거나 창이 다시 활성화될 때 버전을 확인합니다. 배포 식별자가 바뀌었으면 새 버전으로 바꿉니다.
  - 작성 중인 입력이 없으면: 백그라운드 탭은 바로, 보고 있는 화면은 "10초 후 새로고침" 안내 뒤 새로고침합니다 (`나중에`를 누르면 다음 화면 이동 때).
  - 작성 중인 입력이 있으면: 새로고침하지 않고 안내만 띄우며, 저장하거나 다른 화면으로 이동할 때 새 버전으로 엽니다. 입력 내용은 지워지지 않습니다.
  - 배포 직후 이전 버전의 화면 파일을 받지 못하는 오류가 나도 새 버전으로 다시 엽니다.
- 커밋마다 배포 식별자가 달라지므로 `version`을 올리지 않아도 자동 반영됩니다. 사용자에게 보이는 버전 번호를 바꾸려면 `npm version patch`(또는 `minor`)로 올린 뒤 배포합니다.

## 5. 개발 명령

```bash
npm run typecheck     # TypeScript 검사
npm test              # 엔진 골든 테스트 + PDF 렌더링 테스트
npm run check:no-llm  # 정책 검사: 외부 AI 미사용, service_role 사용처 제한, 전 테이블 RLS
npm run build         # 프로덕션 빌드
```

PDF 테스트 결과물을 눈으로 확인하려면 `PDF_OUT` 환경변수에 폴더를 지정하고 `npm test`를 실행합니다.

## 6. 폴더 구조

```
app/(auth)        로그인·기관 가입
app/(app)         기관 화면 (회원, 평가, 운동 계획, 프로그램, 통계, 결과지, 기관 설정, 감사 로그)
app/(app)/admin   시스템 관리자 (기관 관리, 계정·소속 관리, 기준, 운동, 추천 규칙)
app/api           PDF·통계(JSON/CSV) 다운로드
lib/engines       채점, 분석, 추천, 통계, 프로토콜 비교
lib/data          DB 조회·저장 (서버 전용)
lib/pdf           결과지·운동 프로그램·성과보고서 PDF
lib/moca.ts       MoCA 영역 정의, 평가지 OCR 결과 해석
lib/local         로컬 모드 저장소·Supabase 대체 클라이언트 (DB 연동 전 임시)
lib/demo          데모 데이터 생성기 (seed:demo, 로컬 모드 공용)
supabase/migrations  스키마, RLS·트리거, 마스터 데이터
scripts           정책 검사, 데모 데이터
tests             골든 테스트, PDF 테스트
```

## 7. 보안 원칙

- 모든 기관 데이터는 RLS로 소속 기관에만 보이며, 시스템 관리자도 기관의 회원·건강정보는 볼 수 없습니다.
- 건강정보는 서버에서만 조회하고 조회·출력·내보내기를 `audit_logs`에 남깁니다. 데이터 변경은 트리거가 기록합니다.
- 민감정보 동의가 없으면 건강정보·평가를 저장할 수 없습니다 (DB 정책).
- `service_role` 키는 `app/(app)/admin/users/actions.ts`(비밀번호 초기화), `lib/data/accounts.ts`(로그인 방식 조회), `scripts/seed-demo.ts`에서만 사용합니다.
- 소속(`memberships`) 배정·변경은 RLS로 시스템 관리자만 허용합니다. 작업 기관 전환은 `switch_organization()` 함수로만 하며, 활성 소속이 있는 기관으로만 바꿀 수 있습니다.

## 8. MVP 범위와 남은 일

- **참고 기준·추천 규칙·운동 콘텐츠는 모두 초안**입니다. 운영 전에 전문가 검토와 승인이 필요합니다.
- 운동 라이브러리는 계획의 90종 중 42종이 들어 있습니다.
- 대부분의 기능은 REST API 대신 Server Actions로 구현했고, API 라우트는 PDF·통계 다운로드에만 있습니다.
- 아직 없는 것: RLS 자동 테스트(pgTAP), 화면 E2E 테스트(Playwright), P1 평가 항목, 장비 연동.
