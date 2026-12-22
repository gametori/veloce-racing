import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { attachRooms } from './rooms'

export { attachRooms }

// The local launcher attaches this to the same socket as the page. In Compose,
// only Caddy can reach this process and only /ws is proxied to it.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const http = createServer((req, res) => {
    if (req.url === '/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('ok')
    } else res.writeHead(404).end()
  })
  attachRooms(http)
  http.listen(8787, '0.0.0.0')
}
