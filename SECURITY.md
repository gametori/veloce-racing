# 보안과 개인정보

보안 문제는 [GitHub 비공개 취약점 신고](https://github.com/lsh1215/veloce-racing/security/advisories/new)로 알려주세요. 사용한 커밋, 브라우저와 재현 절차를 포함하되, 실제 인증 정보나 카메라 영상은 제외해 주세요.

## 게임과 배포

- 게임은 카메라 영상을 브라우저 안에서 처리합니다. 조작 설정과 최고 기록은 브라우저 저장소에 보관합니다.
- 클라이언트에 전달하는 파일은 방문자가 읽을 수 있습니다. 공개할 파일은 새로 빌드한 `dist/` 안의 정적 파일로 한정하세요.
- [배포 스크립트](deploy/start.sh)는 별도 비밀번호 없이 실행됩니다. [.env.example](.env.example)은 선택 가능한 포트와 도메인 예시입니다. 실행할 때 셸에서 지정합니다. HTTPS 인증서와 키는 Docker 볼륨에 보관합니다.

## 커밋 전 검사

새로 복제한 저장소에서는 [Gitleaks](https://github.com/gitleaks/gitleaks)를 설치한 뒤 아래 명령으로 로컬 훅을 활성화할 수 있습니다. 기존 훅이 있다면 해당 훅에서 `sh scripts/pre-commit`을 호출하세요.

```sh
install -m 755 scripts/pre-commit .git/hooks/pre-commit
```

이 훅은 무시 대상 파일이 강제로 추가됐는지 확인하고 스테이징된 변경에서 민감정보를 검사합니다. 인증 정보가 노출되면 즉시 폐기하고 재발급하세요.
