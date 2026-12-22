# VELOCE 코드 구조

[main.ts](../src/main.ts)에서 화면 전환, 입력 장치, 게임 루프를 연결한다. 한 페이지에서 하나의 서킷을 표시하고, 서킷을 바꾸면 새 페이지에서 WebGL 리소스를 다시 만든다. URL을 해석하는 곳은 [app/track.ts](../src/app/track.ts)다. 레이스는 생성할 때 서킷을 전달받으므로 한 프로세스에서 서로 다른 서킷의 경기를 동시에 계산할 수 있다.

## 혼자 달리기

1. [input](../src/input)에서 키 상태를 읽는다. 손 조향을 선택하면 [영상 워커](../src/input/vision-worker.ts)가 기기에서 처리한 손의 각도를 조향값으로 쓴다.
2. [RaceClock](../src/app/session.ts)이 프레임 사이에 흐른 시간을 누적한다. 카운트다운이 끝나면 1/120초 단위로 [Race.step](../src/simulation/race.ts)을 호출한다. 입력값은 조향, 가속, 제동, 자동 페달 사용 여부다.
3. [simulation](../src/simulation)에서 차량 이동, 상대 AI, 충돌과 페널티를 계산한다. `vehicle.ts`는 차량을 움직이고 `race.ts`는 랩 기록과 순위를 결정한다. 거리와 속도 단위는 m와 m/s다. `s`는 결승선을 지나도 계속 증가하는 누적 거리이며 `offset`은 서킷 중심선에서 오른쪽으로 잰 거리다.
4. [rendering](../src/rendering), [ui](../src/ui), [audio](../src/audio)는 그 결과로 3D 장면, 계기판과 소리를 갱신한다. 주행 라인과 제동 경고는 [같은 목표 속도](../src/simulation/guidance.ts)를 참조한다. 설정과 서킷별 최고 기록은 [app](../src/app)에서 브라우저 저장소에 기록한다.

## 친구와 달리기

같은 [물리 계산](../src/simulation/vehicle.ts)을 서버와 브라우저에서 함께 쓴다. 서버가 각 방의 경기를 판정하고 브라우저는 운전자가 입력한 조작을 즉시 화면에 반영한다.

1. [Online](../src/app/online.ts)이 방 참가, 서킷 전환, 카메라 보정과 준비 상태를 관리한다. [RoomLink](../src/net/link.ts)는 같은 호스트의 `/ws`에 연결해 입력이 바뀌면 즉시 보내고, 유지 중인 입력은 약 33ms 간격으로 다시 보낸다. [프로토콜](../src/net/protocol.ts)은 경기 번호와 입력 순번을 포함한다.
2. [방 서버](../server/rooms.ts)가 연결을 받고 [메시지](../server/messages.ts)를 검증한다. [Room](../server/room.ts)이 출발 조건과 참가자 자리를 관리한다. 입력이 350ms 이상 끊긴 차량에는 브레이크를 적용한다.
3. 서버의 [Heat](../src/simulation/heat.ts)가 1/120초 단위로 여섯 대를 함께 움직이고 접촉, 랩, 페널티와 최종 순위를 계산한다. 방 서버는 초당 약 20회 각 차량의 상태와 마지막으로 받은 입력 순번을 공유한다. 전송이 밀리면 중간 상태를 건너뛴다.
4. [Prediction](../src/net/prediction.ts)은 서버가 보낸 내 차의 상태에 아직 확인되지 않은 입력을 다시 적용하고, 다른 차는 최근 위치와 속도로 움직임을 보간한다. 새 상태가 250ms 넘게 도착하지 않으면 예측을 멈춘다. 순위와 페널티는 서버의 판정을 사용한다.

`npm run build`는 브라우저 파일을 `dist/`에, Node.js 방 서버를 `runtime/rooms.mjs`에 생성한다. 로컬에서는 [실행 스크립트](../scripts/serve.mjs) 하나가 HTTP 요청과 WebSocket 연결을 받는다. [Compose](../compose.yaml)에서는 Caddy가 `/ws`를 내부 `rooms` 서비스로 전달한다. 모든 방은 한 서버 프로세스의 메모리에 있으므로 재시작하면 방과 경기 기록이 사라진다.

## 코드를 바꿀 때

- 조작 장치를 추가할 때는 `input`에서 장치 신호를 읽고 `main.ts`에서 기존 [Input](../src/simulation/vehicle.ts) 형식으로 전달한다.
- 서킷을 추가할 때는 [중심선과 시케인](../src/simulation/track.ts), [노면과 방호벽](../src/simulation/limits.ts), [배경과 트랙 외형](../src/rendering/world), [선택 화면](../src/ui/circuits.ts)을 함께 확인한다. [메뉴 이미지 생성](../scripts/postcards.mjs)과 [빌드의 자산 목록](../scripts/build.mjs)에도 새 코스를 등록한다.
- `npm run check`는 [구조 테스트](../tests/architecture.test.ts)에서 시뮬레이션만 별도 컴파일한다. 이 모듈은 ECMAScript 표준 라이브러리와 내부 모듈에만 의존한다. 브라우저 API, Three.js, Node.js 의존성이 들어오면 검사가 실패한다.
- `npm run test:race`는 브라우저와 별도로 같은 입력을 계산하는 [테스트 드라이버](../tests/drive-browser.mjs)를 사용해 화면의 속도와 랩 진행을 각 입력 시점에 비교한다.
- [멀티플레이 테스트](../tests/multiplayer.mjs)는 `npm run test:multi`로 로컬 서버를 띄워 실행한다. 실행 중인 Compose의 프록시까지 확인하려면 `npm run test:multi -- http://127.0.0.1:8080`을 사용한다.
