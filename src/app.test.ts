import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { join } from 'node:path'
import test from 'node:test'

import { Low, Memory } from 'lowdb'
import { temporaryDirectory } from 'tempy'

import { createApp } from './app.js'
import { Data } from './service.js'

/**
 * Start an app on an OS-assigned port and return its base URL, e.g.
 * `http://127.0.0.1:51280`.
 *
 * Two things here are deliberate, both were flaky-test sources:
 *
 * 1. `listen(0)` instead of `get-port`. get-port probes a port, releases it and
 *    only then do we bind it. On macOS the port it hands back comes out of the
 *    same ephemeral range outgoing connections draw their source port from, so
 *    the port can be taken in the gap (and the bind then fails with
 *    EADDRINUSE). Asking the kernel for port 0 at bind time removes the gap.
 *
 * 2. The server is `unref()`'d, never closed. Registering
 *    `test.after(() => server.close())` from the module body - after the
 *    runner has already started - is racy: node:test may flush that root hook
 *    at a moment when the queue looks drained, which kills a server that later
 *    tests still need. The symptom is exactly one test passing and the rest
 *    failing with ECONNREFUSED. An unref'd server lets the process exit on its
 *    own, so there is nothing to clean up.
 *
 * `unref()` alone is not enough: a net.Server nobody references can be garbage
 * collected together with its handle, which silently stops the socket from
 * accepting connections. So every server is also kept in `servers`.
 */
const servers: Server[] = []

async function listen(app: ReturnType<typeof createApp>): Promise<string> {
  let server: ReturnType<typeof app.listen> | undefined
  await new Promise<void>((resolve, reject) => {
    server = app.listen(0, () => {
      resolve()
    })
    server.once('error', reject)
  })

  if (server === undefined) throw new Error('the test server did not start')

  server.unref()
  servers.push(server)

  const address = server.address()
  if (!server.listening || address === null || typeof address === 'string') {
    throw new Error('the test server is not listening on a TCP port')
  }

  return `http://127.0.0.1:${address.port}`
}

type Test = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  method: HTTPMethods
  url: string
  body?: object
  statusCode: number
}

type HTTPMethods =
  | 'DELETE'
  | 'GET'
  | 'HEAD'
  | 'PATCH'
  | 'POST'
  | 'PUT'
  | 'OPTIONS'

// Create custom static dir with an html file
const tmpDir = temporaryDirectory()
const file = 'file.html'
writeFileSync(join(tmpDir, file), 'utf-8')

// Create app
const db = new Low<Data>(new Memory<Data>(), {})
db.data = {
  posts: [{ id: '1', title: 'foo' }],
  comments: [{ id: '1', postId: '1' }],
  object: { f1: 'foo' },
  contacts: [{ id: '1', name: 'Tracy', mobile: '(555)5417-0987' }],
  groups: [{ id: '1', name: 'collegue' }],
  contacts_groups: [{ id: '1', contactId: '1', groupId: '1' }],
}
const app = createApp(db, { static: [tmpDir] }, false, '', false, '')
const appBase = await listen(app)

await test('createApp', async (t) => {
  // URLs
  const POSTS = '/posts'
  const POSTS_WITH_COMMENTS = '/posts?_embed=comments'
  const POST_1 = '/posts/1'
  const POST_NOT_FOUND = '/posts/-1'
  const POST_WITH_COMMENTS = '/posts/1?_embed=comments'
  const COMMENTS = '/comments'
  const POST_COMMENTS = '/comments?postId=1'
  const NOT_FOUND = '/not-found'
  const OBJECT = '/object'
  const OBJECT_1 = '/object/1'

  const CONTACTS = '/contacts'
  const GROUPS = '/groups'
  const CONTACTS_WITH_GROUPS = '/contacts?_embed=groups'
  const GROUPS_WITH_CONTACTS = '/groups?_embed=contacts'
  const CONTACT_WITH_GROUPS = '/contacts/1?_embed=groups'
  const GROUP_WITH_CONTACTS = '/groups/1?_embed=contacts'

  const arr: Test[] = [
    // Static
    { method: 'GET', url: '/', statusCode: 200 },
    { method: 'GET', url: '/test.html', statusCode: 200 },
    { method: 'GET', url: `/${file}`, statusCode: 200 },

    // CORS
    { method: 'OPTIONS', url: POSTS, statusCode: 204 },

    // API
    { method: 'GET', url: POSTS, statusCode: 200 },
    { method: 'GET', url: POSTS_WITH_COMMENTS, statusCode: 200 },
    { method: 'GET', url: POST_1, statusCode: 200 },
    { method: 'GET', url: POST_NOT_FOUND, statusCode: 404 },
    { method: 'GET', url: POST_WITH_COMMENTS, statusCode: 200 },
    { method: 'GET', url: COMMENTS, statusCode: 200 },
    { method: 'GET', url: POST_COMMENTS, statusCode: 200 },
    { method: 'GET', url: OBJECT, statusCode: 200 },
    { method: 'GET', url: OBJECT_1, statusCode: 404 },
    { method: 'GET', url: NOT_FOUND, statusCode: 404 },
    { method: 'GET', url: CONTACTS, statusCode: 200 },
    { method: 'GET', url: GROUPS, statusCode: 200 },
    { method: 'GET', url: CONTACTS_WITH_GROUPS, statusCode: 200 },
    { method: 'GET', url: GROUPS_WITH_CONTACTS, statusCode: 200 },
    { method: 'GET', url: CONTACT_WITH_GROUPS, statusCode: 200 },
    { method: 'GET', url: GROUP_WITH_CONTACTS, statusCode: 200 },

    {
      method: 'POST',
      url: POSTS,
      body: { title: 'post title' },
      statusCode: 201,
    },
    { method: 'POST', url: POSTS, body: {}, statusCode: 400 },
    { method: 'POST', url: POSTS, statusCode: 400 },
    {
      method: 'POST',
      url: POST_1,
      body: { title: 'post title' },
      statusCode: 404,
    },
    {
      method: 'POST',
      url: POST_NOT_FOUND,
      body: { title: 'post title' },
      statusCode: 404,
    },
    {
      method: 'POST',
      url: OBJECT,
      body: { title: 'post title' },
      statusCode: 400,
    },
    {
      method: 'POST',
      url: OBJECT_1,
      body: { title: 'post title' },
      statusCode: 404,
    },
    {
      method: 'POST',
      url: NOT_FOUND,
      body: { title: 'post title' },
      statusCode: 404,
    },

    {
      method: 'PUT',
      url: POSTS,
      body: { title: 'post title' },
      statusCode: 404,
    },
    { method: 'PUT', url: POSTS, body: {}, statusCode: 400 },
    { method: 'PUT', url: POSTS, statusCode: 400 },
    {
      method: 'PUT',
      url: POST_1,
      body: { title: 'post title' },
      statusCode: 200,
    },
    {
      method: 'PUT',
      url: OBJECT,
      body: { title: 'post title' },
      statusCode: 200,
    },
    {
      method: 'PUT',
      url: OBJECT_1,
      body: { title: 'post title' },
      statusCode: 404,
    },
    {
      method: 'PUT',
      url: POST_NOT_FOUND,
      body: { title: 'post title' },
      statusCode: 404,
    },
    {
      method: 'PUT',
      url: NOT_FOUND,
      body: { title: 'post title' },
      statusCode: 404,
    },

    {
      method: 'PATCH',
      url: POSTS,
      body: { title: 'post title' },
      statusCode: 404,
    },
    { method: 'PATCH', url: POSTS, body: {}, statusCode: 400 },
    { method: 'PATCH', url: POSTS, statusCode: 400 },
    {
      method: 'PATCH',
      url: POST_1,
      body: { title: 'post title' },
      statusCode: 200,
    },
    {
      method: 'PATCH',
      url: OBJECT,
      body: { title: 'post title' },
      statusCode: 200,
    },
    {
      method: 'PATCH',
      url: OBJECT_1,
      body: { title: 'post title' },
      statusCode: 404,
    },
    {
      method: 'PATCH',
      url: POST_NOT_FOUND,
      body: { title: 'post title' },
      statusCode: 404,
    },
    {
      method: 'PATCH',
      url: NOT_FOUND,
      body: { title: 'post title' },
      statusCode: 404,
    },

    { method: 'DELETE', url: POSTS, statusCode: 404 },
    { method: 'DELETE', url: POST_1, statusCode: 200 },
    { method: 'DELETE', url: OBJECT, statusCode: 200 },
    { method: 'DELETE', url: OBJECT_1, statusCode: 404 },
    { method: 'DELETE', url: POST_NOT_FOUND, statusCode: 404 },
    { method: 'DELETE', url: NOT_FOUND, statusCode: 404 },
  ]

  for (const tc of arr) {
    await t.test(`${tc.method} ${tc.url}`, async () => {
      let response: Response
      if (tc.method === 'GET') {
        response = await fetch(`${appBase}${tc.url}`, {
          method: tc.method,
        })
      } else {
        response = await fetch(`${appBase}${tc.url}`, {
          method: tc.method,
          headers: { 'Content-type': 'application/json' },
          body: JSON.stringify(tc.body),
        })
      }
      assert.equal(
        response.status,
        tc.statusCode,
        `${response.status} !== ${tc.statusCode} ${tc.method} ${tc.url} failed`,
      )
    })
  }
})

// ---------------------------------------------------------------------------
// Regression tests: these used to pass on status codes alone while the payload
// was wrong, so they assert bodies now.
// ---------------------------------------------------------------------------

const JSON_HEADERS = { 'Content-type': 'application/json' }

// --- body / shape regressions on a plain (no auth) app ---------------------

const shapeDb = new Low<Data>(new Memory<Data>(), {})
shapeDb.data = {
  posts: [{ id: 1, title: 'foo', tags: [] }],
  object: { f1: 'foo', f2: 'bar' },
}
const shapeBase = await listen(createApp(shapeDb, {}, false, '', false, ''))

await test('pagination carries current and *_url taken from the request url', async () => {
  for (const index of [2, 3, 4, 5]) {
    shapeDb.data['posts']?.push({ id: index, title: `p${index}`, tags: [] })
  }

  const response = await fetch(
    `${shapeBase}/posts?_page=2&_per_page=2&title_like=p`,
  )
  const body = (await response.json()) as Record<string, unknown>

  assert.equal(response.status, 200)
  assert.equal(body['current'], 2)
  assert.equal(body['pages'], 2)
  assert.equal(body['prev'], 1)
  assert.equal(body['next'], null, 'page 2 of 2 has no next page')
  assert.equal(
    body['first_url'],
    '/posts?_page=1&_per_page=2&title_like=p',
    'the other query parameters must survive',
  )
  assert.equal(body['last_url'], '/posts?_page=2&_per_page=2&title_like=p')
})

await test('PATCH a top-level object merges the body, it does not nest it', async () => {
  const response = await fetch(`${shapeBase}/object`, {
    method: 'PATCH',
    headers: JSON_HEADERS,
    body: JSON.stringify({ f2: 'baz' }),
  })
  const body = (await response.json()) as Record<string, unknown>

  assert.equal(response.status, 200)
  assert.deepEqual(body, { f1: 'foo', f2: 'baz' })
  assert.equal(
    body['item'],
    undefined,
    'must not store the old object under "item"',
  )
})

await test('POST accepts array and *Id fields that are not relations', async () => {
  const response = await fetch(`${shapeBase}/posts`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      title: 'with tags',
      tags: ['a', 'b'],
      externalId: 'x',
    }),
  })
  const body = (await response.json()) as Record<string, unknown>

  assert.equal(
    response.status,
    201,
    'arrays/unknown *Id fields must not be rejected',
  )
  assert.deepEqual(body['tags'], ['a', 'b'])
  assert.equal(body['externalId'], 'x')
})

await test('a string id is stored as a number', async () => {
  const response = await fetch(`${shapeBase}/posts`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ id: '42', title: 'explicit id' }),
  })
  const body = (await response.json()) as Record<string, unknown>

  assert.equal(response.status, 201)
  assert.equal(body['id'], 42, 'ids are integers everywhere')
})

await test('a malformed JSON body is a 400, not a 500', async () => {
  const response = await fetch(`${shapeBase}/posts`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: '{bad json',
  })
  const body = (await response.json()) as Record<string, unknown>

  assert.equal(response.status, 400)
  assert.equal(body['statusCode'], 400)
})

await test('an unknown route answers a JSON 404', async () => {
  const response = await fetch(`${shapeBase}/no/such/route`)
  const body = (await response.json()) as Record<string, unknown>

  assert.equal(response.status, 404)
  assert.equal(body['statusCode'], 404)
})

// --- --return-object regressions ------------------------------------------

const objectDb = new Low<Data>(new Memory<Data>(), {})
objectDb.data = { object: { f1: 'foo' }, posts: [{ id: 1, title: 'a' }] }
const objectBase = await listen(createApp(objectDb, {}, false, '', true, ''))

await test('-o mode returns statusCode (camelCase) for an object PATCH', async () => {
  const response = await fetch(`${objectBase}/object`, {
    method: 'PATCH',
    headers: JSON_HEADERS,
    body: JSON.stringify({ f2: 'b' }),
  })
  const body = (await response.json()) as Record<string, unknown>

  assert.equal(response.status, 200)
  assert.equal(body['statusCode'], 200)
  assert.equal(body['StatusCode'], undefined, 'no capital-S typo')
  assert.deepEqual(body['data'], { f1: 'foo', f2: 'b' })
})

// --- auth regressions ------------------------------------------------------

const authDb = new Low<Data>(new Memory<Data>(), {})
authDb.data = {
  users: [
    {
      id: 1,
      username: 'u',
      email: 'u@example.com',
      password: 'p',
      token: null,
      name: 'Real Name',
    },
  ],
  posts: [{ id: 1, title: 'foo' }],
}
const authBase = await listen(createApp(authDb, {}, true, '', false, ''))

await test('auth: no token is a 401', async () => {
  const response = await fetch(`${authBase}/posts`)
  assert.equal(response.status, 401)
})

await test('auth: a query string containing "/auth/login" does not bypass it', async () => {
  const response = await fetch(`${authBase}/posts/1?x=/auth/login`)
  assert.equal(response.status, 401, 'this used to leak data without a token')
})

await test('auth: CORS preflight is not blocked by the auth check', async () => {
  const response = await fetch(`${authBase}/posts`, {
    method: 'OPTIONS',
    headers: {
      origin: 'http://localhost:5173',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type',
    },
  })

  assert.ok(
    response.status < 300,
    `preflight must not 401, got ${response.status}`,
  )
  assert.equal(response.headers.get('access-control-allow-origin'), '*')
  assert.match(
    response.headers.get('access-control-allow-headers') ?? '',
    /authorization/i,
    'a browser cannot send Authorization without it being allowed',
  )
})

await test('auth: a wrong password is a 401 at the HTTP level', async () => {
  const response = await fetch(`${authBase}/auth/login`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ username: 'u', password: 'nope' }),
  })
  const body = (await response.json()) as Record<string, unknown>

  assert.equal(response.status, 401)
  assert.equal(body['statusCode'], 401)
})

let token = ''

await test('auth: login returns a token and never echoes the password', async () => {
  const response = await fetch(`${authBase}/auth/login`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ username: 'u', password: 'p' }),
  })
  const body = (await response.json()) as { user: Record<string, unknown> }

  assert.equal(response.status, 200)
  assert.equal(body.user['password'], undefined, 'password must not be echoed')
  assert.equal(body.user['name'], 'Real Name')
  assert.equal(typeof body.user['token'], 'string')
  token = String(body.user['token'])
  assert.ok(token.length >= 32)
})

// 0.1.15 - 0.1.22 documented `email` as the login identifier. Users upgrading
// from those versions must still be able to log in.
await test('auth: login accepts email as well as username', async () => {
  const response = await fetch(`${authBase}/auth/login`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ email: 'u@example.com', password: 'p' }),
  })
  const body = (await response.json()) as { user: Record<string, unknown> }

  assert.equal(response.status, 200)
  assert.equal(body.user['username'], 'u')
  assert.equal(body.user['password'], undefined)
  assert.equal(typeof body.user['token'], 'string')

  // Logging in rotates the token, so the later tests must use the new one.
  token = String(body.user['token'])

  const wrong = await fetch(`${authBase}/auth/login`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ email: 'u@example.com', password: 'x' }),
  })
  assert.equal(wrong.status, 401)
})

await test('auth: a valid token passes, in header and in ?_token=', async () => {
  const byHeader = await fetch(`${authBase}/posts`, {
    headers: { authorization: `Bearer ${token}` },
  })
  assert.equal(byHeader.status, 200)

  const byQuery = await fetch(`${authBase}/posts?_token=${token}`)
  assert.equal(byQuery.status, 200)

  const body = (await byQuery.json()) as Array<Record<string, unknown>>
  assert.equal(
    body.length,
    1,
    `_token must not be treated as a filter: ${JSON.stringify(body)}`,
  )
})

await test('auth: logout only clears the token, it keeps the rest of the record', async () => {
  const response = await fetch(`${authBase}/auth/logout`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  })
  assert.equal(response.status, 200)

  const users = authDb.data['users'] as Array<Record<string, unknown>>
  assert.equal(users[0]?.['username'], 'u')
  assert.equal(
    users[0]?.['name'],
    'Real Name',
    'logout must not wipe other fields',
  )
  assert.equal(users[0]?.['token'], null)

  const after = await fetch(`${authBase}/posts`, {
    headers: { authorization: `Bearer ${token}` },
  })
  assert.equal(after.status, 401, 'the old token must be rejected')
})
