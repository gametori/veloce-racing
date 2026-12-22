# VELOCE 홈서버 배포

Docker Engine과 Docker Compose v2(`up --wait` 지원)가 있는 Linux 또는 macOS에서 실행한다. 게임은 브라우저에서 동작하고, 컨테이너의 Caddy는 빌드된 정적 파일을 제공한다. 첫 빌드에는 Docker Hub와 npm 레지스트리에 연결할 수 있어야 한다.

## 로컬 또는 기존 HTTPS 프록시

```sh
git clone https://github.com/lsh1215/veloce-racing.git
cd veloce-racing
./deploy/start.sh
```

같은 컴퓨터에서 [게임 열기](http://127.0.0.1:8080/). 기본 포트가 사용 중이면 `VELOCE_PORT=9080 ./deploy/start.sh`로 바꾼다. 이 명령은 로컬 루프백에서만 게임을 제공한다. 홈서버의 기존 프록시가 호스트에서 실행된다면 전용 도메인의 `/` 전체를 `http://127.0.0.1:8080`으로 전달한다. 게임 파일은 `/vision/` 등 루트 기준 주소를 쓴다.

## 도메인으로 직접 HTTPS 제공

1. 게임 전용 도메인이 홈서버를 가리키도록 DNS를 설정한다. 서버에서 외부 TCP 80과 443을 받을 수 있게 하고, 공유기가 있으면 두 포트를 홈서버로 전달한다.
2. 저장소 루트에서 아래 예시 도메인을 실제 호스트 이름으로 바꿔 실행한다. 도메인을 설정하면 컨테이너가 80과 443을 추가로 공개한다.

```sh
VELOCE_DOMAIN=race.example.com ./deploy/start.sh
```

3. `https://race.example.com/`에 접속해 키보드 주행과 손 인식 카메라 권한을 확인한다. Caddy가 인증서를 비동기로 발급하고 갱신한다. 인증서와 개인 키는 서버의 `caddy_data` 볼륨에 저장된다. [Caddy 자동 HTTPS 안내](https://caddyserver.com/docs/automatic-https)

손 인식을 쓰는 각 플레이어는 HTTPS 주소 또는 자기 기기의 localhost로 게임을 열고 브라우저에서 카메라를 허용한다. [카메라 접근 조건](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

## 상태 확인과 업데이트

```sh
docker compose --env-file /dev/null ps
docker compose --env-file /dev/null logs --tail 50 game
curl -fsSI http://127.0.0.1:8080/vision/wasm/vision_wasm_internal.wasm
```

상태가 `healthy`이면 컨테이너가 게임 첫 화면에 응답한다. 위 요청의 응답 형식은 `application/wasm`이다. 도메인 배포 시 외부 기기에서도 HTTPS 접속을 확인한다.

업데이트하려면 `git pull --ff-only` 후 처음 사용한 포트와 도메인 값을 넣어 같은 실행 명령을 반복한다. 스크립트는 명령에 지정한 환경변수를 사용한다. 컨테이너는 Docker가 재시작될 때 자동으로 실행된다.

종료할 때는 인증서 볼륨을 보존한다.

```sh
docker compose --env-file /dev/null down
```
