#!/bin/zsh -f
cd -- "${0:A:h}" || exit 1
for bin in "$HOME"/.nvm/versions/node/v*/bin/node(NOn) /opt/homebrew/bin/node /usr/local/bin/node; do
  if [[ -x "$bin" ]] && "$bin" -e 'process.exit(Number(process.versions.node.split(".")[0]) < 20 ? 1 : 0)'; then
    if [[ "$1" == "--no-open" ]]; then exec "$bin" scripts/serve.mjs; fi
    exec "$bin" scripts/serve.mjs --open
  fi
done
echo "Node.js 20 이상이 필요합니다."
exit 1
