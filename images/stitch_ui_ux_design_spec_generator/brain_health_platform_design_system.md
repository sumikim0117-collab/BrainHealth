---
name: "Brain Health Management Platform — Design System"
description: "B2B·B2G 시니어 기관용 인지·근육 건강관리 SaaS 플랫폼을 위한 고가독성 라이트 중심 디자인 시스템"
---

## Overview

**Brain Health Management Platform**은 노인복지관, 보건소, 주간보호센터 등 시니어 건강증진 기관의 사회복지사, 운동지도자, 건강관리 담당자가 사용하는 B2B·B2G 전문 웹 서비스입니다.

이 디자인 시스템은 **신뢰감 있는 임상적 명료함(Clinical Clarity)**과 **명확한 행동 유도(Actionable Warmth)**를 결합합니다. 공신력 있는 B2B·B2G 기관 플랫폼에 어울리는 **딥 네이비(Deep Navy)**를 주조색으로 삼고, 시니어 인지·신체 활력과 즉각적인 주의를 요하는 포인트에 **오렌지(Orange)**를 보조 강조색으로 배치합니다. 눈의 피로를 줄여주는 쿨 화이트 바탕(`#FAF9FD`) 위에서 연속형 측정값(m/s, kg, 초, %)과 사전·사후 변화량을 오독 없이 즉시 스캔할 수 있습니다.

- **대상 사용자:** PC와 태블릿 환경에서 회원 등록, 수동 측정값 입력, Brain–Muscle Matrix 분석, 맞춤 운동 승인, Effect Size 성과 보고를 수행하는 기관 실무자 및 총괄 관리자.
- **시각적 원칙:** 100점 만점의 임의 통합 점수나 장식적 레이더 차트를 배제하고, 연속형 측정값(m/s, kg, 초, %)과 사전·사후 변화량, 안전성 주의 상태를 오독 없이 즉시 스캔할 수 있는 정돈된 데이터 계층을 유지합니다.

## Colors

팔레트는 공공·의료 기관의 신뢰감과 안정성을 상징하는 **딥 네이비(Deep Navy)**를 Primary로 삼고, 활력과 주의·안전 필터 및 핵심 강조 포인트에 **오렌지(Orange)** 계열의 Tertiary 및 Accent를 배치합니다. 기본 모드는 밝은 기관 사무·현장 환경에 최적화된 **Light Mode**입니다.

- **Primary (`#002046` / `#1B365D`):** 주요 CTA(신규 측정·평가, 프로그램 승인), 활성 네비게이션, 브랜드 아이덴티티를 나타냅니다.
- **Secondary (`#565F70`):** 보조 액션, 필터 칩, 중립적 상태 배지에 사용됩니다.
- **Tertiary / Orange Accent (`#A04100` / `#E66E2A`):** 낙상 위험, 운동 제한사항, 승인 대기 배지 등 담당자 확인이 필요한 안전성 주의 및 활력 포인트에 사용합니다.
- **Surface 계층:** `surface (#FAF9FD)` 위에 `surface-container-lowest (#FFFFFF)` 카드를 올려 미세한 톤 차이로 영역을 구분하며, 불필요한 외곽선 남용을 줄입니다.

```yaml
colors:
  accent: "#E66E2A"
  success: "#0E6A5C"
  on-success: "#FFFFFF"
  success-container: "#C7E6DD"
  on-success-container: "#00382F"
  warning: "#A04100"
  on-warning: "#FFFFFF"
  warning-container: "#FFDBCC"
  on-warning-container: "#562000"
  light:
    primary: "#002046"
    on-primary: "#FFFFFF"
    primary-container: "#1B365D"
    on-primary-container: "#D6E3FF"
    secondary: "#565F70"
    on-secondary: "#FFFFFF"
    secondary-container: "#D7E0F5"
    on-secondary-container: "#131C2B"
    tertiary: "#A04100"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#FFDBCC"
    on-tertiary-container: "#562000"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FAF9FD"
    on-background: "#1A1B1E"
    surface: "#FAF9FD"
    surface-dim: "#DAD9DD"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F4F3F7"
    surface-container: "#EFEDF1"
    surface-container-high: "#E9E7EB"
    surface-container-highest: "#E3E2E6"
    on-surface: "#1A1B1E"
    surface-variant: "#E0E2EC"
    on-surface-variant: "#44474E"
    outline: "#74777F"
    outline-variant: "#C4C6CF"
    inverse-surface: "#2F3033"
    inverse-on-surface: "#F1F0F4"
    inverse-primary: "#AEC7F7"
  dark:
    primary: "#AEC7F7"
    on-primary: "#143057"
    primary-container: "#1B365D"
    on-primary-container: "#87A0CD"
    secondary: "#BEC7DB"
    on-secondary: "#283141"
    secondary-container: "#3E4758"
    on-secondary-container: "#ACB5CA"
    tertiary: "#FFB693"
    on-tertiary: "#562000"
    tertiary-container: "#5F2400"
    on-tertiary-container: "#F87C37"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#121316"
    on-background: "#E3E2E6"
    surface: "#121316"
    surface-dim: "#121316"
    surface-bright: "#38393C"
    surface-container-lowest: "#0D0E11"
    surface-container-low: "#1A1B1E"
    surface-container: "#1E2022"
    surface-container-high: "#292A2D"
    surface-container-highest: "#343538"
    on-surface: "#E3E2E6"
    surface-variant: "#44474E"
    on-surface-variant: "#C4C6CF"
    outline: "#8E9099"
    outline-variant: "#44474E"
    inverse-surface: "#E3E2E6"
    inverse-on-surface: "#2F3033"
    inverse-primary: "#465F88"
```

## Typography

한글 가독성과 임상 수치의 정밀한 정렬을 동시에 확보하기 위해 **Noto Sans KR**을 제목과 본문 전체에 사용하고, 회원 고유번호(`BH-0001`), Effect Size(`dz`), DTC(%) 등 코드·고정폭 수치에는 **Source Code Pro**를 조합합니다. 모든 수치 데이터와 테이블 셀은 `tabular-nums`를 기본 적용해 사전·사후 값의 자릿수가 수직으로 정확히 정렬되도록 합니다.

```yaml
typography:
  display-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Noto Sans KR"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "Noto Sans KR"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Noto Sans KR"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Noto Sans KR"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Noto Sans KR"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Noto Sans KR"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Noto Sans KR"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

PC(1280px 이상)에서는 좌측 248px 고정 사이드바와 유동적 메인 콘텐츠 영역(최대 너비 1360px, 12컬럼 CSS Grid)을 사용합니다. 태블릿(768px~1023px)에서는 사이드바를 접이식 드로어로 전환하고 4열 KPI 카드를 2열로 재배치하며, 모바일(767px 이하)에서는 단일 컬럼으로 스택합니다. 모든 간격은 4px/8px 기반 스케일을 엄격히 따릅니다.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

의료·복지 기관용 업무 툴의 시각적 피로도를 낮추기 위해 무거운 드롭 섀도우를 지양하고 **Tonal Layers + Low-Contrast Outlines** 전략을 사용합니다.

- 기본 페이지 배경(`surface`) 위에 흰색 카드(`surface-container-lowest`)를 배치하고, `1px solid`의 연한 경계선(`outline-variant`)과 아주 옅은 앰비언트 섀도우(`0 1px 3px rgba(24, 28, 27, 0.04)`)만으로 레이어를 분리합니다.
- 사이드바와 상단 헤더는 `surface-container-lowest` 또는 `surface-container-low`를 사용하여 작업 영역과 자연스럽게 구분합니다.
- 모달과 드로어에만 중간 수준의 부유감(`0 12px 32px rgba(24, 28, 27, 0.12)`)을 부여합니다.

## Shapes

정확성과 친근함의 균형을 맞추기 위해 과도하게 둥글거나 날카로운 모서리를 피하고 **절제된 중간 라운드(Medium-Soft Corners)**를 사용합니다.

- 버튼, 입력 필드, 필터 칩: `8px` (`DEFAULT`)
- 데이터 카드, 차트 컨테이너, 테이블 래퍼: `12px` (`md`)
- 모달, 주요 배너: `16px` (`lg`)
- 상태 배지, 아바타, 카운트 필: `9999px` (`full`)

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

현장 측정 중 태블릿·PC 조작이 빠르고 방해받지 않도록 모션은 즉각적이고 절제되어 있습니다. 장식적인 반복 애니메이션이나 레이아웃을 밀어내는 전환은 사용하지 않으며, `transform`, `opacity`, 색상 변화만 허용합니다.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **어조(Tone):** 전문적이고 명확하며 실무 중심적인 한국어 존댓말/명사형 레이블을 혼용합니다. 추상적인 마케팅 문구 대신 구체적인 지표와 행동을 직접 표기합니다.
- **비진단 원칙(Non-Diagnostic Policy):** 모든 인지·근력 평가 화면과 결과지에는 치매 진단이나 근감소증 확진을 암시하는 용어를 절대 사용하지 않습니다. 대신 "인지기능 참고 수준", "기능 저하 가능성", "비진단 건강증진 목적"으로 명확히 표기합니다.
- **버튼 및 액션 레이블:** "확인", "제출" 같은 모호한 표현 대신 "신규 측정·평가 시작", "운동 프로그램 승인", "PDF 결과지 출력"처럼 결과가 드러나는 동사형 레이블을 사용합니다.
- **수치 및 결측값 표기:** 미실시 평가 항목은 `0`이 아닌 `미실시` 또는 `—`로 표기합니다. 모든 단위는 원자료 기준(`점`, `kg`, `초`, `m/s`, `%`)을 병기하고, 날짜는 `YYYY.MM.DD` 형식을 유지합니다.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
