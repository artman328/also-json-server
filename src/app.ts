import { randomBytes } from 'node:crypto'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  App,
  type ErrorHandler,
  type NextFunction,
  type Request,
  type Response,
} from '@tinyhttp/app'
import { cors } from '@tinyhttp/cors'
import { Eta } from 'eta'
import { Low } from 'lowdb'
import sirv from 'sirv'

import {
  type Data,
  isEmptyObject,
  isItem,
  type Item,
  Service,
} from './service.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const isProduction = process.env['NODE_ENV'] === 'production'

// Maximum accepted request body, 10 MiB. Prevents a single request from
// eating all the memory of the process.
const BODY_LIMIT = 10 * 1024 * 1024
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
// Query parameters holding a number rather than a filter value
const NUMERIC_PARAMS = ['_start', '_end', '_limit', '_page', '_per_page']

const randInt = (min: number, max: number) =>
  Math.floor(Math.random() * (max - min + 1)) + min

export type AppOptions = {
  static?: string[]
}

const eta = new Eta({
  views: join(__dirname, '../views'),
  cache: isProduction,
})

/**
 * Read and parse a JSON body.
 * - rejects bodies larger than `limit` with 413 (stream is drained, not buffered)
 * - rejects malformed JSON with 400 instead of letting it bubble up as 500
 */
function jsonBody(limit = BODY_LIMIT) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!BODY_METHODS.has(req.method ?? '')) {
      next()
      return
    }

    const declared = Number(req.headers['content-length'])
    if (Number.isFinite(declared) && declared > limit) {
      res.status(413).json({
        statusCode: 413,
        message: `Payload too large: limit is ${limit} bytes`,
      })
      return
    }

    const chunks: Buffer[] = []
    let size = 0
    try {
      for await (const chunk of req as AsyncIterable<Buffer | string>) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        size += buffer.length
        // Keep draining after the limit so the connection stays healthy,
        // but stop buffering.
        if (size <= limit) chunks.push(buffer)
      }
    } catch (error) {
      next(error)
      return
    }

    if (size > limit) {
      res.status(413).json({
        statusCode: 413,
        message: `Payload too large: limit is ${limit} bytes`,
      })
      return
    }

    const raw = Buffer.concat(chunks).toString('utf8')
    if (raw.trim() === '') {
      req.body = {}
      next()
      return
    }

    try {
      req.body = JSON.parse(raw) as unknown
    } catch {
      res.status(400).json({
        statusCode: 400,
        message: 'Bad request: body is not valid JSON',
      })
      return
    }

    next()
  }
}

/**
 * Delay middleware, only registered when a delay is actually requested.
 * Previously every request paid a `setTimeout(next, 0)` turn.
 */
function delayed(delay: string) {
  const isAuto = delay === 'auto'
  const parsed = Number.parseInt(delay, 10)
  const fixed =
    Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 600_000) : 0

  if (!isAuto && fixed === 0) return null

  return (_req: Request, _res: Response, next: NextFunction) => {
    setTimeout(next, isAuto ? randInt(300, 1000) : fixed)
  }
}

// `statusCode` on a service result means "this is an error/notice object",
// not a record.
function statusOf(result: unknown): number | undefined {
  if (typeof result !== 'object' || result === null) return undefined
  const code = (result as Record<string, unknown>)['statusCode']
  return typeof code === 'number' ? code : undefined
}

function applyStatus(res: Response, result: unknown): number | undefined {
  const code = statusOf(result)
  if (code !== undefined) res.statusCode = code
  return code
}

function isFailed(code: number | undefined): boolean {
  return code !== undefined && code >= 400
}

function numericField(value: unknown, key: string): number | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const field = (value as Record<string, unknown>)[key]
  return typeof field === 'number' ? field : undefined
}

// tinyhttp has no Express-style 4-argument error middleware: errors (including
// the 404 for an unmatched route, which comes in as `{code: 404}`) go to
// `app.onError`.
const errorHandler: ErrorHandler = (err, _req, res) => {
  const raw =
    statusOf(err) ?? numericField(err, 'status') ?? numericField(err, 'code')
  const code = raw !== undefined && raw >= 400 && raw < 600 ? raw : 500
  const message =
    err instanceof Error && err.message !== ''
      ? err.message
      : code === 404
        ? 'Not found'
        : 'Internal Server Error'

  if (code >= 500 && !isProduction) console.error(err)
  if (res.headersSent) return

  res.status(code).json({
    statusCode: code,
    message: isProduction && code >= 500 ? 'Internal Server Error' : message,
  })
}

function pathnameOf(req: Request): string {
  const path = req.path
  if (typeof path === 'string' && path !== '') return path
  const url = req.url ?? ''
  const index = url.indexOf('?')
  return index === -1 ? url : url.slice(0, index)
}

function asItem(value: unknown): Item | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }

  return value as Item
}

// Never echo the stored password back to the client.
function withoutSecret(record: unknown): unknown {
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    return record
  }

  const copy = { ...(record as Record<string, unknown>) }
  delete copy['password']
  return copy
}

function generateToken(): string {
  return randomBytes(32).toString('hex')
}

export function createApp(
  db: Low<Data>,
  options: AppOptions = {},
  auth: boolean,
  path: string,
  return_object: boolean,
  delay: string,
) {
  const service = new Service(db)
  service.return_object = return_object

  const app = new App({ onError: errorHandler })

  // 1. delay (only when asked for)
  const delayMiddleware = delayed(delay)
  if (delayMiddleware) app.use(delayMiddleware)

  // 2. CORS must come before auth: a browser preflight carries no Authorization
  // header, so sending OPTIONS through the auth check would 401 every request
  // coming from a browser.
  // `authorization` has to be listed explicitly: @tinyhttp/cors only allows
  // `content-type` by default, and a browser drops the request otherwise.
  const corsOptions = {
    origin: '*',
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'content-type',
      'authorization',
      'accept',
      'origin',
      'x-requested-with',
    ],
  }
  // `cors()` already answers OPTIONS with 204 and never calls next(), so no
  // separate OPTIONS route is needed (registering both set the headers twice).
  app.use(cors(corsOptions))

  // 3. auth
  const extractToken = (req: Request): string | null => {
    const header = req.headers.authorization
    if (header && header.split(' ').length > 1) {
      return header.split(' ')[1] ?? null
    }

    const queryToken = req.query['_token']
    if (typeof queryToken === 'string' && queryToken !== '') {
      delete req.query['_token']
      return queryToken
    }

    return null
  }

  const unauthorized = (res: Response) => {
    res.status(401).json({ statusCode: 401, message: 'Unauthorized' })
  }

  const loginPath = `${path}/auth/login`

  app.use((req: Request, res: Response, next: NextFunction) => {
    // A CORS preflight never carries credentials and never touches data.
    if (req.method === 'OPTIONS') {
      next()
      return
    }

    if (!auth) {
      delete req.query['_token']
      next()
      return
    }

    // Compare the pathname only. `req.url` contains the query string, so the
    // old `req.url.includes('/auth/login')` check let
    // `GET /posts/1?x=/auth/login` through without a token.
    const pathname = pathnameOf(req)
    if (pathname === '/' || pathname === loginPath) {
      next()
      return
    }

    const token = extractToken(req)
    if (!token) {
      unauthorized(res)
      return
    }

    const { result, user } = service.checkToken(token)
    if (!result) {
      unauthorized(res)
      return
    }

    // Per-request storage. A field on the Service singleton was shared by all
    // in-flight requests, so one user's logout could target another user.
    res.locals['user'] = user
    next()
  })

  // 4. Static files
  app.use(sirv('public', { dev: !isProduction }))
  options.static
    ?.map((dir) => (isAbsolute(dir) ? dir : join(process.cwd(), dir)))
    .forEach((dir) => app.use(sirv(dir, { dev: !isProduction })))

  // 5. Body parser
  app.use(jsonBody())

  app.post(loginPath, async (req, res) => {
    const body = asItem(req.body)
    // `email` is what 0.1.15 - 0.1.22 documented and what existing clients
    // send; `username` is what older releases and this fork's README used.
    // Accept either so an upgrade does not lock every current user out.
    const identifier = body?.['email'] ?? body?.['username']
    const password = body?.['password']

    if (typeof identifier !== 'string' || typeof password !== 'string') {
      res.status(400).json({
        statusCode: 400,
        message: 'Bad request: email (or username) and password are required',
      })
      return
    }

    const { result, user } = service.login(identifier, password)
    if (!result) {
      // A failed login is a 401 at the HTTP level. It used to answer 200 with
      // `{status_code: 401}` in the body, which every `res.ok` check reads as
      // success.
      res.status(401).json({ statusCode: 401, message: 'Unauthorized' })
      return
    }

    const token = generateToken()
    const updated = await service.patchById('users', String(user['id']), {
      token,
    })
    const code = statusOf(updated)
    if (isFailed(code)) {
      res.status(code ?? 500).json({
        statusCode: code ?? 500,
        message: `Login failed: ${String(
          (updated as Record<string, unknown>)['message'],
        )}`,
      })
      return
    }

    const record = return_object
      ? (updated as Record<string, unknown>)['data'] ?? user
      : updated
    res.status(200).json({ statusCode: 200, user: withoutSecret(record) })
  })

  app.get('/', (_req, res) => {
    res.send(eta.render('index.html', { data: db.data, path }))
  })

  const logout = async (_req: Request, res: Response) => {
    const user = res.locals['user'] as Item | undefined
    if (user?.['id'] === undefined) {
      unauthorized(res)
      return
    }

    // Only drop the token. The old handler ran a PUT-semantics update with
    // `{username, password}`, which deleted every other field of the user
    // record (name, avatar, ...) as a side effect of logging out.
    const updated = await service.patchById('users', String(user['id']), {
      token: null,
    })
    const code = statusOf(updated)
    if (isFailed(code)) {
      res.status(code ?? 500).json({
        statusCode: code ?? 500,
        message: `Logout failed: ${String(
          (updated as Record<string, unknown>)['message'],
        )}`,
      })
      return
    }

    res.status(200).json({ statusCode: 200, message: 'Logout Success' })
  }

  app.post(`${path}/auth/logout`, logout)
  // Kept for backwards compatibility. Prefer POST: a GET must not mutate state.
  app.get(`${path}/auth/logout`, logout)

  app.get(`${path}/:name`, (req, res, next) => {
    const { name = '' }: { name?: string } = req.params
    const query: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(req.query)) {
      if (value === undefined) continue

      if (NUMERIC_PARAMS.includes(key) && typeof value === 'string') {
        const parsed = Number.parseInt(value, 10)
        if (!Number.isNaN(parsed)) query[key] = parsed
        continue
      }

      query[key] = value
    }
    const data = service.find(name, query, req.url)
    applyStatus(res, data)
    res.locals['data'] = data
    next()
  })

  app.get(`${path}/:name/:id`, (req, res, next) => {
    const { name = '', id = '' } = req.params
    const data = service.findById(name, id, { _embed: req.query['_embed'] })
    applyStatus(res, data)
    res.locals['data'] = data
    next()
  })

  app.post(`${path}/:name`, async (req, res, next) => {
    const { name = '' } = req.params
    const body = asItem(req.body)
    if (!body || isEmptyObject(body)) {
      res.status(400).json({
        statusCode: 400,
        message: 'Bad request: no data provided',
      })
      return
    }

    const data = await service.create(name, body)
    const code = applyStatus(res, data)
    if (!isFailed(code)) res.status(201)
    res.locals['data'] = data
    next()
  })

  app.put(`${path}/:name`, async (req, res, next) => {
    const { name = '' } = req.params
    const body = asItem(req.body)
    if (!body || isEmptyObject(body)) {
      res.status(400).json({
        statusCode: 400,
        message: 'Bad request: no data provided',
      })
      return
    }

    const data = await service.update(name, body)
    applyStatus(res, data)
    res.locals['data'] = data
    next()
  })

  app.put(`${path}/:name/:id`, async (req, res, next) => {
    const { name = '', id = '' } = req.params
    const body = asItem(req.body)
    if (!body || isEmptyObject(body)) {
      res.status(400).json({
        statusCode: 400,
        message: 'Bad request: no data provided',
      })
      return
    }

    const data = await service.updateById(name, id, body)
    applyStatus(res, data)
    res.locals['data'] = data
    next()
  })

  app.patch(`${path}/:name`, async (req, res, next) => {
    const { name = '' } = req.params
    const body = asItem(req.body)
    if (!body || isEmptyObject(body)) {
      res.status(400).json({
        statusCode: 400,
        message: 'Bad request: no data provided',
      })
      return
    }

    const data = await service.patch(name, body)
    applyStatus(res, data)
    res.locals['data'] = data
    next()
  })

  app.patch(`${path}/:name/:id`, async (req, res, next) => {
    const { name = '', id = '' } = req.params
    const body = asItem(req.body)
    if (!body || isEmptyObject(body)) {
      res.status(400).json({
        statusCode: 400,
        message: 'Bad request: no data provided',
      })
      return
    }

    const data = await service.patchById(name, id, body)
    applyStatus(res, data)
    res.locals['data'] = data
    next()
  })

  app.delete(`${path}/:name`, async (req, res, next) => {
    const { name = '' } = req.params
    const data = await service.destroyObject(name)
    applyStatus(res, data)
    res.locals['data'] = data
    next()
  })

  app.delete(`${path}/:name/:id`, async (req, res, next) => {
    const { name = '', id = '' } = req.params
    const data = await service.destroyById(name, id, req.query['_dependent'])
    applyStatus(res, data)
    res.locals['data'] = data
    next()
  })

  app.use(`${path}/:name`, (req, res) => {
    if (
      ['PUT', 'POST', 'PATCH'].includes(req.method ?? '') &&
      (!isItem(req.body) || isEmptyObject(req.body))
    ) {
      res.status(400).json({
        statusCode: 400,
        message: 'Bad request: no data provided',
      })
      return
    }

    const data: unknown = res.locals['data']
    if (data === undefined) {
      res.status(404).json({ statusCode: 404, message: 'Not found' })
      return
    }

    res.json(data)
  })

  return app
}
