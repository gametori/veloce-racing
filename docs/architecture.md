# VELOCE 코드 구조

[main.ts](../src/main.ts)에서 화면 전환, 입력 장치, 게임 루프를 연결한다. 한 페이지에서 하나의 서킷을 표시하고, 서킷을 바꾸면 새 페이지에서 WebGL 리소스를 다시 만든다. URL을 해석하는 곳은 [app/track.ts](../src/app/track.ts)다. 레이스는 생성할 때 서킷을 전달받으므로 한 프로세스에서 서로 다른 서킷의 경기를 동시에 계산할 수 있다.

## 한 프레임의 흐름

1. [input](../src/input)에서 키 상태를 읽는다. 손 조향을 선택하면 [영상 워커](../src/input/vision-worker.ts)가 기기에서 처리한 손의 각도를 조향값으로 쓴다.
2. [RaceClock](../src/app/session.ts)이 프레임 사이에 흐른 시간을 누적한다. 카운트다운이 끝나면 1/120초 단위로 [Race.step](../src/simulation/race.ts)을 호출한다. 입력값은 조향, 가속, 제동, 자동 페달 사용 여부다.
3. [simulation](../src/simulation)에서 차량 이동, 상대 AI, 충돌과 페널티를 계산한다. `vehicle.ts`는 차량을 움직이고 `race.ts`는 랩 기록과 순위를 결정한다. 거리와 속도 단위는 m와 m/s다. `s`는 결승선을 지나도 계속 증가하는 누적 거리이며 `offset`은 서킷 중심선에서 오른쪽으로 잰 거리다.
4. [rendering](../src/rendering), [ui](../src/ui), [audio](../src/audio)는 그 결과로 3D 장면, 계기판과 소리를 갱신한다. 주행 라인과 제동 경고는 [같은 목표 속도](../src/simulation/guidance.ts)를 참조한다. 설정과 서킷별 최고 기록은 [app](../src/app)에서 브라우저 저장소에 기록한다.

## 코드를 바꿀 때

- 조작 장치를 추가할 때는 `input`에서 장치 신호를 읽고 `main.ts`에서 기존 [Input](../src/simulation/vehicle.ts) 형식으로 전달한다.
- 서킷을 추가할 때는 [중심선과 시케인](../src/simulation/track.ts), [노면과 방호벽](../src/simulation/limits.ts), [배경과 트랙 외형](../src/rendering/world), [선택 화면](../src/ui/circuits.ts)을 함께 확인한다. [메뉴 이미지 생성](../scripts/postcards.mjs)과 [빌드의 자산 목록](../scripts/build.mjs)에도 새 코스를 등록한다.
- `npm run check`는 [구조 테스트](../tests/architecture.test.ts)에서 시뮬레이션만 별도 컴파일한다. 이 모듈은 ECMAScript 표준 라이브러리와 내부 모듈에만 의존한다. 브라우저 API, Three.js, Node.js 의존성이 들어오면 검사가 실패한다.
- `npm run test:race`는 브라우저와 별도로 같은 입력을 계산하는 [테스트 드라이버](../tests/drive-browser.mjs)를 사용해 화면의 속도와 랩 진행을 각 입력 시점에 비교한다.
