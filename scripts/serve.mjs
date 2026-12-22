import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { attachRooms } from '../runtime/rooms.mjs'

const host = '127.0.0.1'
const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  woff2: 'font/woff2',
  wasm: 'application/wasm',
  task: 'application/octet-stream',
  txt: 'text/plain; charset=utf-8',
}
const dist = new URL('../dist/', import.meta.url)
const banner = 'veloce-costa-azzurra'
export function server() {
  const app = createServer(async (req, res) => {
    const path = req.url.split('?')[0]
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (
      req.headers.host !== host + ':' + res.socket.localPort ||
      !['HEAD', 'GET'].includes(req.method) ||
      !/^(?:vision\/(?:wasm\/)?)?[\w-]+\.(?:html|js|css|svg|webp|woff2|wasm|task|txt)$/.test(file)
    ) {
      res.writeHead(404).end()
      return
    }
    try {
      const data = await readFile(new URL(file, dist))
      res.writeHead(200, {
        'content-type': types[file.split('.').pop()],
        'cache-control': 'no-cache',
        'x-game': banner,
        'x-content-type-options': 'nosniff',
        'permissions-policy': 'microphone=(), camera=(self)',
        'content-security-policy': `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' ws://${host}:${res.socket.localPort}; base-uri 'none'; frame-ancestors 'none'`,
      })
      res.end(data)
    } catch (error) {
      if (error.code === 'ENOENT') res.writeHead(404).end()
      else {
        console.error('Unable to load game asset', file, error.code)
        res.writeHead(500).end()
      }
    }
  })
  attachRooms(app)
  return app
}

async function launch(port) {
  const url = 'http://' + host + ':' + port
  const game = server()
  game.on('error', async (e) => {
    if (e.code !== 'EADDRINUSE' || port >= 5198) throw e
    const probe = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(800) }).catch(
      () => null
    )
    if (probe?.headers.get('x-game') === banner) openGame(url)
    else await launch(port + 1)
  })
  game.listen(port, host, () => openGame(url))
}
function openGame(url) {
  console.log('VELOCE  •  ' + url + '\n종료하려면 이 창에서 Ctrl+C를 누르세요.')
  if (process.argv.includes('--open')) {
    const child = spawn('/usr/bin/open', ['-a', 'Google Chrome', url])
    child.on('exit', (code) => {
      if (code) spawn('/usr/bin/open', [url])
    })
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await launch(5178)
