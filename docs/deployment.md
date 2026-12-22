# VELOCE 홈서버 배포

Docker Engine과 Docker Compose v2(`up --wait` 지원)가 있는 Linux 또는 macOS에서 실행한다. 첫 빌드에는 Docker Hub와 npm 레지스트리에 연결할 수 있어야 한다. 관리 대시보드에서는 이 저장소 루트의 `compose.yaml`을 하나의 스택으로 등록하고, 배포 시 이미지를 다시 빌드하도록 설정한다.

| 서비스 | 역할 | 연결 경로 |
| --- | --- | --- |
| `game` | Caddy가 브라우저용 게임 파일을 제공하고 WebSocket을 중계한다. | 기본 `127.0.0.1:8080` |
| `rooms` | Node.js가 참가자, 차량 물리, 충돌, 랩, 페널티와 순위를 계산한다. | Compose 내부망의 `rooms:8787` |

빌드 결과 중 `dist/`만 정적 사이트로 배포하면 혼자 AI와 달릴 수 있다. 실시간 레이스는 같은 호스트의 `/ws` 경로를 사용한다. 아래 배포 명령이 두 서비스를 함께 준비한다.

## 로컬 또는 기존 HTTPS 프록시

배포할 브랜치에 멀티플레이 변경이 포함됐는지 확인한다. 로컬 소스를 홈서버에 이미 준비했다면 저장소 루트에서 마지막 줄만 실행한다.

```sh
git clone https://github.com/lsh1215/veloce-racing.git
cd veloce-racing
./deploy/start.sh
```

같은 컴퓨터에서 [게임 열기](http://127.0.0.1:8080/). 기본 포트가 사용 중이면 `VELOCE_PORT=9080 ./deploy/start.sh`로 바꾼다. 기본값은 호스트 내부 접속만 허용한다. 친구에게는 아래 방법 중 하나로 만든 외부 HTTPS 주소에서 초대 링크를 복사해 보낸다.

- **기존 프록시 또는 Cloudflare Tunnel**을 호스트에서 실행한다면 전용 도메인의 `/` 전체를 `http://127.0.0.1:8080`으로 전달한다. 외부 도메인과 포트가 담긴 원래 `Host` 및 `Origin`을 유지하고 `/ws`의 WebSocket 업그레이드를 허용한다. 프록시를 별도 컨테이너에서 실행할 때 그 안의 `127.0.0.1`은 프록시 자신을 가리킨다. 이 경우 프록시를 게임의 Compose 기본 네트워크에 연결하고 `http://game:8080`으로 전달한다. [Cloudflare WebSocket 설정](https://developers.cloudflare.com/network/websockets/) · [Caddy 프록시 설정](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)
- **Caddy로 직접 HTTPS**를 제공할 때는 아래 절차를 따른다.

## 도메인으로 직접 HTTPS 제공

1. 게임 전용 도메인이 홈서버를 가리키도록 DNS를 설정한다. 서버에서 외부 TCP 80과 443을 받을 수 있게 하고, 공유기가 있으면 두 포트를 홈서버로 전달한다.
2. 저장소 루트에서 아래 예시 도메인을 실제 호스트 이름으로 바꿔 실행한다. 도메인을 설정하면 컨테이너가 80과 443을 추가로 공개한다.

```sh
VELOCE_DOMAIN=race.example.com ./deploy/start.sh
```

3. `https://race.example.com/`에 접속해 키보드 주행과 손 인식 카메라 권한을 확인한다. Caddy가 인증서를 비동기로 발급하고 갱신한다. 인증서와 개인 키는 서버의 `caddy_data` 볼륨에 저장된다. [Caddy 자동 HTTPS 안내](https://caddyserver.com/docs/automatic-https)

손 인식을 쓰는 각 플레이어는 HTTPS 주소 또는 자기 기기의 localhost로 게임을 열고 브라우저에서 카메라를 허용한다. [카메라 접근 조건](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

## 상태 확인과 업데이트

두 서비스가 모두 `healthy`인지 확인한다. 호스트 포트를 바꿨다면 아래 8080도 바꾼다.

```sh
docker compose --env-file /dev/null ps
docker compose --env-file /dev/null logs --tail 50 game rooms
docker compose --env-file /dev/null exec -T rooms wget -qO- http://127.0.0.1:8787/health
curl -fsSI http://127.0.0.1:8080/vision/wasm/vision_wasm_internal.wasm
```

방 서버의 내부 상태 확인 결과는 `ok`, 손 인식 모듈의 응답 형식은 `application/wasm`이다. 브라우저 일반 창과 시크릿 창에서 같은 주소를 열어 키보드로 한 방에 입장하고 두 차량이 함께 출발하는지 확인한다. 브라우저 네트워크 탭에서 `/ws` 연결 후 프레임이 오가야 한다. 도메인 배포 시 외부 기기에서도 같은 절차를 반복한다.

방 서버 한 프로세스가 여러 방을 메모리에 보관한다. **방 서버를 교체하거나 재시작하면 진행 중인 경기가 종료된다.** 레이스가 끝난 뒤 업데이트하고, `rooms` 복제본은 1개로 유지한다. 멀티플레이 연결이 실패하면 먼저 외부 프록시의 호스트 전달, WebSocket 지원, `rooms` 상태를 차례대로 확인한다.

업데이트하려면 `git pull --ff-only` 후 처음 사용한 포트와 도메인 값을 넣어 같은 실행 명령을 반복한다. 스크립트는 명령에 지정한 환경변수를 사용한다. 컨테이너는 Docker가 재시작될 때 자동으로 실행된다.

종료할 때는 인증서 볼륨을 보존한다.

```sh
docker compose --env-file /dev/null down
```
