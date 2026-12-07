import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { buildCoreTransaction } from './buildCoreTransaction.mjs'
import { findTestnetUtxo } from './findTestnetUtxo.mjs'

const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']]
])
const handlers = new Map([
  ['/build-transaction', buildCoreTransaction],
  ['/find-utxo', findTestnetUtxo]
])
const port = Number(process.env.TEST_DAPP_PORT ?? 4178)

function reply (response, status, type, body) {
  response.writeHead(status, {
    'Content-Type': `${type}; charset=utf-8`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  })
  response.end(body)
}

const server = createServer(async (request, response) => {
  const file = files.get(request.url)
  if (request.method === 'GET' && file != null) {
    const [name, type] = file
    const body = await readFile(new URL(name, import.meta.url)).catch(() => null)
    if (body == null) reply(response, 500, 'text/plain', 'Could not read the test page')
    else reply(response, 200, type, body)
    return
  }

  const handle = handlers.get(request.url)
  if (request.method !== 'POST' || handle == null) {
    reply(response, 404, 'text/plain', 'Not found')
    return
  }

  try {
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
      reply(response, 415, 'application/json', JSON.stringify({ error: 'The request body must be JSON.' }))
      return
    }
    let body = ''
    for await (const chunk of request) {
      if (body.length + chunk.length > 8192) throw new Error('The request body is too large.')
      body += chunk
    }
    const result = await handle(JSON.parse(body))
    reply(response, 200, 'application/json', JSON.stringify(result))
  } catch (error) {
    reply(response, 400, 'application/json', JSON.stringify({ error: error.message }))
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Dash Extension test dApp: http://127.0.0.1:${server.address().port}/`)
})
