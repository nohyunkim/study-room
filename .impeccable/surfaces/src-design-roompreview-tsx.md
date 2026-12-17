---
version: 1
slug: "src-design-roompreview-tsx"
primary_target: "src/design/RoomPreview.tsx"
related_targets: []
---

# Surface brief: 방 화면 (디자인 시스템 기준 화면)

- Scope: 방 화면 1개. #26에서는 정적 미리보기(가짜 데이터)로 디자인 시스템을 검증하고, 실제 기능은 #10·#15에서 붙인다.
- Mode: Operate
- Audience/job: 수험생이 방에 들어와 공유 타이머와 같이 있는 사람을 한눈에 보고, 방장이면 타이머를 조작한다.
- Constraints: 타이머와 참여자는 같은 비중. 게임처럼 요란하지 않게, 너무 어둡거나 무겁지 않게. 다른 프로젝트의 초록·청록·파랑·크림 계열 금지.
- User steer (decision round): 와인색 조합 확정. 좌석은 카드 나열이 아니라 칸막이·스탠드·공부 중 상태가 그림으로 보이게. 타이머 주변 여백을 줄이고 오늘 공부 시간·목표 달성률을 배치. 헤더를 두껍게 해서 브랜드가 드러나게. 명암 대비를 올리고 영역 구분을 분명히.
- Open decisions: 일일 목표 시간 기능은 계획에 없다. 미리보기에는 넣고, 저장 기능은 별도 이슈로 정한다.

## Direction contract

THESIS: 방 화면은 독서실 한 줄이다. 참여자는 칸막이 책상 하나하나로 그려지고, 집중 중인 자리는 스탠드가 켜진다. 흰 카드에 상태 배지를 붙이는 공부 앱의 기본형을 거부한다.

OWN-WORLD: 와인색 칸막이(#7B3F4C 계열)가 헤더와 좌석 칸막이를 차지하고, 회백색 바탕(#F1EEEF)과 짙은 잉크(#26222A)가 본문을 받친다. 스탠드 불빛은 살구색(#F08A5D) 하나로만 쓴다: 집중 중 표시, 진행 막대, 현재 상태. 영역은 1px 선과 확실한 명도 차이로 나누고, 숫자는 Pretendard 고정폭 숫자.

STORY: 들어오자마자 남은 시간과 지금 불 켜진 자리 수를 읽는다. 내 오늘 공부 시간과 목표까지 남은 양을 확인하고, 방장은 타이머를 멈추거나 넘긴다. 자리비움인 사람은 불이 꺼진 자리로 보인다.

FIRST VIEWPORT: 두꺼운 와인색 헤더(브랜드, 방 탭, 내 계정) 아래 방 제목·초대 코드 줄. 본문은 5:6 두 열: 왼쪽은 큰 시계·진행 막대·방장 조작에 오늘 공부 시간과 목표 달성률을 붙인 타이머 패널, 오른쪽은 칸막이 책상 8석이 2줄로 놓인 열람실. 주 조작은 타이머 패널 아래 "일시정지".

FORM: 독서실 좌석 (grounded list #1, IMPECCABLE'S PICK). seed:d31d9415285ac5b9

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
