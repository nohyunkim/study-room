---
name: StudyRoom
description: 독서실 한 줄처럼 같이 앉아 집중하는 온라인 스터디룸
colors:
  wine-950: '#2f151c'
  wine-900: '#4e2530'
  wine-800: '#64303c'
  wine-700: '#7b3f4c'
  wine-600: '#94505e'
  wine-200: '#e4c9d0'
  wine-100: '#f3e6e9'
  wine-50: '#faf4f5'
  lamp: '#f08a5d'
  lamp-strong: '#e06b38'
  lamp-soft: '#fde1d2'
  lamp-ink: '#a4492a'
  ground: '#f1eeef'
  surface: '#ffffff'
  desk: '#e6dfe2'
  ink: '#26222a'
  ink-muted: '#5e5660'
  line: '#dad1d5'
  line-strong: '#c2b5bb'
  secondary: '#ebe5e7'
  destructive: '#c2362f'
typography:
  timer:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: 'clamp(4rem, 9vw, 7rem)'
    fontWeight: 700
    lineHeight: 1
    letterSpacing: '-0.04em'
    fontFeature: "'tnum'"
  headline:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: '28px'
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: '-0.02em'
  brand:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: '21px'
    fontWeight: 800
    letterSpacing: '-0.02em'
  stat:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: '20px'
    fontWeight: 700
    fontFeature: "'tnum'"
  title:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: '15px'
    fontWeight: 600
  body:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: '14px'
    fontWeight: 400
  meta:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: '13px'
    fontWeight: 400
  label:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: '12px'
    fontWeight: 500
  seat-number:
    fontFamily: 'Pretendard Variable, Pretendard, system-ui, -apple-system, sans-serif'
    fontSize: '11px'
    fontWeight: 600
    letterSpacing: '0.05em'
    fontFeature: "'tnum'"
rounded:
  sm: '6px'
  md: '8px'
  lg: '10px'
  xl: '14px'
  full: '9999px'
spacing:
  xs: '8px'
  sm: '12px'
  md: '16px'
  lg: '20px'
  xl: '32px'
components:
  app-header:
    backgroundColor: '{colors.wine-700}'
    textColor: '{colors.surface}'
    height: '72px'
  header-tab:
    textColor: '{colors.wine-100}'
    typography: '{typography.body}'
    rounded: '{rounded.lg}'
    padding: '12px 16px'
  header-tab-hover:
    backgroundColor: '{colors.wine-800}'
  header-tab-active:
    backgroundColor: '{colors.ground}'
    textColor: '{colors.ink}'
  panel:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.ink}'
    rounded: '{rounded.xl}'
  panel-header:
    typography: '{typography.title}'
    padding: '12px 20px'
  button-primary:
    backgroundColor: '{colors.wine-700}'
    textColor: '{colors.surface}'
    rounded: '{rounded.lg}'
    height: '40px'
    padding: '0 16px'
  button-outline:
    backgroundColor: '{colors.ground}'
    textColor: '{colors.ink}'
    rounded: '{rounded.lg}'
    height: '36px'
    padding: '0 12px'
  button-outline-hover:
    backgroundColor: '{colors.secondary}'
  button-ghost:
    textColor: '{colors.ink-muted}'
    rounded: '{rounded.lg}'
    height: '40px'
    padding: '0 12px'
  carrel:
    backgroundColor: '{colors.wine-800}'
    rounded: '{rounded.lg}'
  carrel-backboard:
    backgroundColor: '{colors.wine-700}'
  carrel-desk-lit:
    backgroundColor: '{colors.wine-50}'
    textColor: '{colors.ink}'
  carrel-desk-off:
    backgroundColor: '{colors.desk}'
    textColor: '{colors.ink}'
  carrel-empty:
    textColor: '{colors.ink-muted}'
    rounded: '{rounded.lg}'
  progress-phase:
    backgroundColor: '{colors.lamp}'
    rounded: '{rounded.full}'
    height: '8px'
  progress-goal:
    backgroundColor: '{colors.wine-700}'
    rounded: '{rounded.full}'
    height: '6px'
  invite-code:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.ink}'
    rounded: '{rounded.md}'
    padding: '6px 12px'
---

# Design System: StudyRoom

## Overview

**Creative North Star: "와인색 칸막이 독서실"**

방 화면은 독서실 한 줄이다. 참여자는 흰 카드에 붙은 상태 배지가 아니라 칸막이 책상 하나하나로 그려지고, 집중 중인 자리는 스탠드가 켜진다. 와인색은 칸막이와 헤더라는 구조물에만 쓰이고, 그 안쪽은 회백색 바탕과 흰 패널, 짙은 잉크 글자가 받친다. 빛은 살구색 스탠드 하나뿐이다. 그 빛이 보이는 곳이 곧 "지금 집중하고 있는 곳"이다.

긴 공부 시간 내내 옆 창이나 책상 위 휴대폰에 켜 두는 화면이라 조용해야 하지만 흐릿하면 안 된다. 영역은 1px 선과 확실한 명도 차이로 나누고, 그림자는 칸막이 책상에만 둔다. 숫자는 고정폭으로 고정해 타이머가 바뀌어도 화면이 흔들리지 않는다. 게임처럼 요란한 장식, 어두운 테마, 공부 앱의 흰 카드 + 색 배지 기본형은 쓰지 않는다. 초록·청록·파랑·크림 계열은 다른 프로젝트와 겹치므로 팔레트에서 제외한다.

**Key Characteristics:**

- 두꺼운 와인색 헤더(72px)와 와인색 칸막이 좌석이 서비스 정체성을 만든다.
- 살구색 스탠드 빛은 "집중 중"과 진행 표시에만 나타난다.
- 밝은 테마 하나. 회백색 바탕 위 흰 패널, 1px 선으로 구획.
- 큰 고정폭 타이머 숫자가 화면의 주인공이고, 좌석 그림이 같은 비중으로 옆에 선다.
- 한국어는 어절 단위로 줄바꿈한다 (`word-break: keep-all`).

## Colors

와인 한 가지 색조의 명도 단계에 살구색 빛 하나를 더한, 실내 조명 아래 독서실의 팔레트다.

### Primary

- **칸막이 와인** (#7b3f4c, `wine-700`): 헤더 바탕, 좌석 뒷판, 주 버튼, 목표 달성 막대. shadcn `primary`와 같은 값이다.
- **깊은 칸막이** (#64303c, `wine-800`): 좌석 칸막이 테두리, 헤더 안 hover 바탕.
- **그늘 와인** (#2f151c / #4e2530, `wine-950` / `wine-900`): 좌석 번호판 바탕(반투명), 계정 이니셜 글자, 일러스트 외곽선.
- **연한 와인** (#94505e / #e4c9d0 / #f3e6e9 / #faf4f5, `wine-600`·`200`·`100`·`50`): 포커스 링과 휴식 점(`600`), 선택 영역과 헤더 위 보조 글자(`200`·`100`), 불 켜진 책상과 요약 줄 바탕(`50`).

### Secondary

- **스탠드 빛** (#f08a5d, `lamp`): 집중 페이즈 점, 타이머 진행 막대, 켜진 스탠드 갓과 빛줄기.
- **진한 빛** (#e06b38, `lamp-strong`): 일러스트 안의 연필처럼 빛 계열의 진한 점.
- **빛 웅덩이** (#fde1d2, `lamp-soft`): 집중 점의 링, 책상 위 빛 웅덩이.
- **빛 글자** (#a4492a, `lamp-ink`): "집중 중" 상태 글자와 "N명 집중 중" 요약처럼 빛 색을 글자로 써야 할 때. 흰 바탕 대비를 맞춘 값이다.

### Neutral

- **열람실 바닥** (#f1eeef, `ground`): 페이지 바탕, 활성 헤더 탭, outline 버튼 바탕.
- **패널 흰색** (#ffffff, `surface`): 패널, 초대 코드 상자.
- **불 꺼진 책상** (#e6dfe2, `desk`): 휴식 중·자리비움 좌석의 책상면.
- **잉크** (#26222a, `ink`): 본문과 숫자.
- **흐린 잉크** (#5e5660, `ink-muted`): 보조 설명, 메타 정보, 라벨.
- **선** (#dad1d5 / #c2b5bb, `line` / `line-strong`): 패널 테두리와 구획선 / 입력 테두리, 초대 코드 테두리, 빈자리 점선.
- **회색 칸** (#ebe5e7, `secondary`): 진행 막대 트랙, "일시정지됨" 같은 작은 태그 바탕.
- **오류** (#c2362f, `destructive`): 오류와 위험 조작에만.

### Named Rules

**The One Lamp Rule.** 살구색(`lamp*`)은 "집중 중" 상태와 진행 표시에만 쓴다. 장식, 브랜드 강조, 일반 버튼에는 쓰지 않는다. 빛이 보이면 누군가 집중하고 있다는 뜻이어야 한다.

**The Token-Only Rule.** 컴포넌트는 `src/index.css`의 토큰(`wine-*`, `lamp*`, `ink*`, `line*`, `ground`, `surface`, `desk`)만 쓰고 hex를 직접 쓰지 않는다. SVG 일러스트 내부(로고, 스탠드, 책상 소품)만 예외다.

## Typography

**Font:** Pretendard Variable (fallback: Pretendard, system-ui, -apple-system, sans-serif). 제목도 본문과 같은 서체를 쓰고, 굵기와 크기 차이로만 위계를 만든다. 초대 코드만 고정폭 시스템 서체(`font-mono`)에 넓은 자간(0.18em)을 쓴다.

### Hierarchy

- **Timer** (700, clamp(4rem, 9vw, 7rem), 1, -0.04em, 고정폭 숫자): 남은 시간. 화면에서 가장 큰 글자이고 책상 위 휴대폰 거리에서 읽혀야 한다.
- **Headline** (700, 28px, 1.25, -0.02em): 방 제목.
- **Brand** (800, 19px / 21px(sm 이상), -0.02em): 헤더의 StudyRoom 글자.
- **Stat** (700, 18px / 20px(sm 이상), 고정폭 숫자): 오늘 공부 시간, 달성률, 남은 양.
- **Title** (600, 15px): 패널 제목, 좌석의 닉네임, 페이즈 이름.
- **Body** (400–500, 14px): 헤더 탭, 버튼, 부제.
- **Meta** (400–500, 13px): 패널 헤더 오른쪽 설명, 시작·다음 정보, 좌석 상태 글자.
- **Label** (500, 12px): 요약 칸의 항목 이름.
- **Seat Number** (600, 11px, 넓은 자간, 고정폭 숫자): 좌석 번호판 "01".

### Named Rules

**The Tabular Rule.** 시간·숫자·좌석 번호·인원수는 모두 `tabular` 유틸리티(`tabular-nums`, `tnum`)로 쓴다. 값이 바뀌어도 글자 폭이 흔들리지 않아야 한다.

**The Keep-All Rule.** 본문은 `word-break: keep-all`과 `overflow-wrap: anywhere`로 어절 단위 줄바꿈을 한다. 한국어 단어가 중간에서 끊기지 않게 하고, 긴 영문·코드만 필요할 때 끊는다.

## Layout

- 콘텐츠 최대 폭 1400px, 가운데 정렬. 좌우 여백 16px(모바일) / 32px(sm 이상).
- 헤더 높이 72px. 방 탭은 헤더 아래 가장자리에 붙고, 활성 탭은 페이지 바탕색으로 이어져 아래 화면과 연결된다. 모바일에서는 탭 줄이 가로 스크롤되고 오른쪽 끝이 흐려진다.
- 방 화면 본문은 lg(1024px) 이상에서 5:6 두 열이다. 왼쪽은 타이머 패널과 오늘 요약, 오른쪽은 열람실(두 행 차지). 그 아래로는 한 열로 쌓인다.
- 열람실 좌석 그리드는 모바일 2열, sm(640px) 이상 4열, 간격 12px. 좌석 비율은 모바일 1:1, sm 이상 5:6.
- 패널 사이 간격 16px / 20px(sm 이상). 패널 안 좌우 여백 20px, 패널 헤더 세로 여백 12px.
- 브레이크포인트는 Tailwind 기본값(sm 640px, lg 1024px)만 쓴다.

## Elevation & Depth

화면은 평평하다. 패널은 그림자 없이 1px `line` 테두리와 흰색/회백색 명도 차이로 떠 보인다. 깊이를 가진 것은 칸막이 책상 하나뿐이다.

**Shadow Vocabulary**

- `0 3px 8px -3px rgb(47 21 28 / 0.45)`: 칸막이 좌석(Carrel)만. 와인 그늘색으로 책상이 바닥 위에 놓인 느낌을 준다.

**The Flat Panel Rule.** 패널, 버튼, 입력에는 그림자를 쓰지 않는다. 구획은 선과 명도 차이로만 한다.

## Shapes

- 기준 반경 `--radius` 10px. 버튼·좌석·헤더 탭 윗모서리 10px(`lg`), 패널 14px(`xl`), 초대 코드 상자 8px(`md`), 번호판과 작은 태그 6px(`sm`), 진행 막대와 상태 점은 완전한 원.
- 좌석은 바깥 와인 테두리(칸막이) 안에 책상면이 아래쪽만 둥글게 들어앉은 구조다. 빈자리는 2px 점선(`line-strong`)으로 그린다.
- 아이콘은 lucide 선 아이콘(16px 기본, 상태 표시 14px)을 쓴다.

## Components

### App Header

두껍고 단단한 와인색 띠. 바탕 `wine-700`, 높이 72px. 왼쪽에 BrandMark(칸막이 책상과 켜진 스탠드 그림)와 StudyRoom 글자, 가운데에 내 방 탭(방 이름 + 고정폭 인원수 "6/8"), 오른쪽에 계정 버튼(이니셜 원 `wine-100` 바탕, `wine-900` 글자). 비활성 탭 글자 `wine-100`, hover 시 `wine-800` 바탕. 활성 탭은 `ground` 바탕에 `ink` 글자이고 `aria-current="page"`.

### Panel

조용한 흰 상자. `surface` 바탕, 1px `line` 테두리, 14px 반경. 헤더 줄은 왼쪽에 Title 크기의 제목, 오른쪽에 Meta 크기의 `ink-muted` 설명을 두고 아래에 1px `line`을 긋는다. 타이머 패널, 열람실, 오늘 요약이 모두 이 형식이다.

### Buttons (shadcn Button)

- **Primary:** `wine-700` 바탕, 흰 글자, 10px 반경, 높이 40px(타이머 조작) 또는 36px. hover 시 80% 불투명도. 화면당 주 조작 하나(예: "일시정지").
- **Outline:** `ground` 바탕, 1px `line` 테두리, `ink` 글자. hover 시 `secondary` 바탕.
- **Ghost:** 바탕 없이 `ink-muted` 글자. 초기화처럼 덜 중요한 조작.
- 공통: 아이콘 16px + 글자, 누르면 1px 내려앉는다(`translate-y-px`), 비활성은 50% 불투명도, 포커스는 `ring` 색 3px 링.

### Carrel (Signature Component)

독서실 칸막이 책상 한 칸. `wine-800` 칸막이 테두리 안에 `wine-700` 뒷판(높이 30%)이 있고, 뒷판에 좌석 번호판(`wine-950` 45% 바탕, `wine-100` 글자, "방장"/"나" 표시)과 스탠드 그림이 달린다. 그 아래 책상면에 소품 그림, 닉네임(15px, 600), 상태 줄(아이콘 + 글자)이 놓인다.

- **집중 중:** 스탠드 갓이 `lamp`로 켜지고, 빛줄기와 빛 웅덩이가 `lamp-on`(420ms)으로 나타난다. 책상면 `wine-50`, 펼친 책과 연필. 상태 글자 `lamp-ink`.
- **휴식 중:** 스탠드 꺼짐(`wine-900` 갓), 책상면 `desk`, 김이 오르는 머그컵. 상태 글자 `ink-muted`.
- **자리비움:** 스탠드 꺼짐, 책상면 `desk`, 덮어 둔 책. 상태 글자 `ink-muted`, 경과 시간 메모를 고정폭으로 덧붙인다.
- **빈자리:** 점선 테두리, 반투명 흰 바탕, 번호와 "빈자리" 글자.
- `figure`에 "01번 열공중(나), 집중 중" 형태의 `aria-label`을 붙인다.

### Status Label

참여자 상태의 이름과 아이콘은 `src/features/presence/status.ts`의 `PRESENCE_STATUS`에서만 가져온다: 집중 중(LampDesk), 휴식 중(Coffee), 자리비움(MoonStar). 화면에서는 언제나 아이콘 + 글자로 함께 쓴다.

### Progress Bars

- **페이즈 진행:** 높이 8px, `secondary` 트랙, `lamp` 채움, 완전한 원 모서리. 지금 돌아가는 집중·휴식 시간을 보여준다.
- **오늘 목표:** 높이 6px, `wine-100` 트랙, `wine-700` 채움. 누적 기록이므로 빛 색을 쓰지 않는다.
- 둘 다 `role="progressbar"`와 `aria-valuenow`를 갖는다.

### Today Summary

3칸 통계 줄. `wine-50` 60% 바탕, 칸 사이 1px `line`. 각 칸은 Label(12px) 아래 Stat(20px, 고정폭). 아래에 학습 기록·퀴즈 바로가기 줄을 붙인다.

### Phase Indicator

타이머 위 "집중 시간 · 3번째" 줄. 10px 원 점이 집중일 때 `lamp` + `lamp-soft` 4px 링, 휴식일 때 `wine-600` + `wine-100` 링. 멈춰 있으면 `secondary` 바탕의 "일시정지됨" 태그를 붙인다.

### Invite Code

`surface` 바탕, 1px `line-strong` 테두리, 8px 반경, 고정폭 서체 15px 600, 자간 0.18em. 옆에 outline "복사" 버튼, 복사 결과는 토스트(sonner)로 알린다.

## Do's and Don'ts

### Do:

- **Do** 색은 `src/index.css` 토큰만 쓴다. hex는 SVG 일러스트 내부에서만 허용한다.
- **Do** `lamp`(#f08a5d)는 집중 중 표시와 진행 막대에만 쓰고, 글자로 쓸 때는 `lamp-ink`(#a4492a)를 쓴다.
- **Do** 참여자 상태는 `PRESENCE_STATUS`의 아이콘과 글자를 함께 보여준다.
- **Do** 시간·숫자·좌석 번호에는 `tabular`를 붙인다.
- **Do** 패널은 `surface` 바탕 + 1px `line` 테두리 + 14px 반경으로 만든다.
- **Do** 움직임은 짧게(스탠드 켜짐 420ms) 두고, `prefers-reduced-motion: reduce`에서는 모든 애니메이션·전환을 1ms로 줄인다.
- **Do** 포커스는 2px `wine-600` 윤곽선과 2px 간격으로 보이게 한다.

### Don't:

- **Don't** 초록·청록·파랑·크림 계열 색을 쓰지 않는다.
- **Don't** 어두운 테마를 만들지 않는다. 밝은 테마 하나만 쓴다.
- **Don't** 상태를 색만으로 구분하지 않는다. 상태 이름이나 아이콘을 컴포넌트 안에서 새로 정의하지 않는다.
- **Don't** `lamp` 계열을 장식, 브랜드 강조, 일반 버튼에 쓰지 않는다.
- **Don't** 패널·버튼에 그림자를 넣지 않는다. 그림자는 칸막이 좌석 전용이다.
- **Don't** 참여자를 흰 카드 + 색 상태 배지로 나열하지 않는다. 좌석은 칸막이 책상 그림으로 보여준다.
