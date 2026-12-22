# VELOCE

[![CI](https://github.com/lsh1215/veloce-racing/actions/workflows/ci.yml/badge.svg)](https://github.com/lsh1215/veloce-racing/actions/workflows/ci.yml)

키보드나 웹캠으로 포뮬러 차량을 운전하는 3D 브라우저 레이싱 게임입니다. 세 서킷 중 하나를 골라 AI 드라이버 다섯 명과 두 바퀴를 겨룹니다. 손 인식과 차량 물리는 플레이어의 기기에서 처리합니다.

| Costa Azzurra · 4.572 km | Alpen Ring · 4.837 km | Dune Sprint · 4.714 km |
|:---:|:---:|:---:|
| ![해안 서킷](assets/costa.webp) | ![산악 서킷](assets/alpine.webp) | ![사막 서킷](assets/dunes.webp) |

[주행 가이드](docs/driving.md) · [코드 구조](docs/architecture.md) · [홈서버 배포](docs/deployment.md) · [보안](SECURITY.md)

## 시작하기

Node.js 22와 WebGL 2를 지원하는 브라우저가 필요합니다.

```sh
git clone https://github.com/lsh1215/veloce-racing.git
cd veloce-racing
npm ci
npm run build
npm start
```

터미널에 표시된 주소를 여세요. 기본 주소는 [http://127.0.0.1:5178](http://127.0.0.1:5178)입니다. macOS에서는 빌드 후 [VELOCE.command](VELOCE.command)를 더블클릭해 Chrome에서 열 수 있습니다. 서버를 종료하려면 실행한 터미널에서 Control+C를 누르세요.

**키보드**로 시작하면 왼손으로 `X`를 눌러 가속하고 `Z`로 제동합니다. 오른손으로 `←`와 `→`를 눌러 조향합니다. `C`는 시점, `L`은 주행 라인, `Esc`는 일시 정지와 설정입니다.

**손 인식**에서는 카메라를 허용하고 편한 위치에서 손을 1.5초 유지하세요. `Space`를 누르면 직진 자세를 다시 맞춥니다. 영상은 기기에서만 처리하며, 카메라 접근에는 localhost 또는 HTTPS가 필요합니다.

## 배포

Docker Compose v2가 설치된 호스트에서 저장소를 복제한 뒤 아래 명령 하나로 빌드하고 실행합니다.

```sh
./deploy/start.sh
```

기본 실행 주소는 [http://127.0.0.1:8080](http://127.0.0.1:8080)입니다. 외부 접속은 [기존 프록시 또는 전용 도메인 설정](docs/deployment.md)을 따르세요. 정적 호스팅을 쓴다면 `npm run build`로 만든 `dist/` 전체를 사이트 루트에 배포하세요.

## 개발 및 검증

TypeScript와 Three.js로 차량과 서킷을 생성합니다. WebGL 2로 반사와 그림자를 표현하고 프레임 간격에 맞춰 렌더 해상도를 조절합니다. 주행 물리는 초당 120번 갱신합니다. 속도에 따른 조향 한계와 노면별 그립은 게임용으로 조정했습니다. 8단 변속과 엔진·바람·타이어 소리는 Web Audio로 합성합니다.

MediaPipe Hand Landmarker는 별도 워커에서 한 번에 한 프레임씩 처리합니다. 손을 놓치면 겹치는 영역을 확대해 다시 찾습니다. 모델, WebAssembly와 폰트는 빌드에 포함됩니다. 출처와 라이선스는 [THIRD_PARTY.md](THIRD_PARTY.md)와 빌드할 때 생성되는 `dist/licenses.txt`에 있습니다.

로컬에서 `npm run check`로 타입 검사, 린트, 테스트와 빌드를 한 번에 실행합니다. GitHub Actions에서는 커밋 이력의 민감정보, npm 의존성, 컨테이너 실행과 HTTPS 설정도 검사합니다.

브라우저 테스트는 `npx playwright install chromium`으로 Chromium을 설치한 뒤 실행하세요. 첫 `npm run e2e`와 `npm run benchmark` 실행 시 공식 MediaPipe 테스트 사진을 내려받고 SHA-256을 확인합니다. 스크린샷은 `test-results/`에 저장됩니다.

| 검증 | 성공 기준 |
| --- | --- |
| `npm run check` | 엄격한 타입 검사, 린트, 단위·시나리오 테스트와 빌드가 통과합니다. |
| `npm run e2e` | 수동 운전, 가속만 했을 때의 이탈, 복귀, 실제 손 인식 모델과 모의 영상, 기기 교체, 권한 거절, 일시 정지와 재연결을 확인합니다. 물리 카메라는 켜지 않습니다. |
| `npm run test:controls` | 재지정한 키, 설정 복원, 주행 중 시점·라인 전환, 랩타임 글자 위치, 타력주행과 제동의 차이를 확인합니다. |
| `npm run test:line` | 세 코스에서 라인을 켜고 끈 두 번의 레이스를 비교해 매 프레임 조작·속도·순위·기록이 일치해야 합니다. |
| `npm run test:race` | 세 코스에서 방향키 입력으로 두 바퀴씩 완주합니다. 가속한 브라우저 시계로 랩과 순위, 서킷별 기록의 즉시 표시 및 새로고침 후 복원을 확인합니다. |
| `npm run test:cut` | 1인칭으로 세 코스에서 시케인을 가로지릅니다. 복귀 시 3초가 한 번만 추가되고 해당 랩이 최고 기록 후보에서 제외되는지 확인합니다. |
| `npm run test:display` | 기본 포트 5178에 게임이 실행 중일 때 네 가지 해상도에서 버튼 위치와 전체 화면 전환을 검증합니다. |
| `npm run benchmark` | 1280×800에서 세 코스를 각각 실시간 키보드 입력으로 달린 뒤 모의 양손 추적도 측정합니다. 3초 예열 후 20초간 브라우저 애니메이션 콜백 빈도와 간격을 측정하며 초당 30회 미만이면 실패합니다. |
