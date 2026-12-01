# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] - 2026-12-01

A correctness pass. Everything below was reproduced against `0.1.14` first, and each fix has a regression test.

### Fixed

- **Auth bypass.** The middleware exempted any request whose *full URL* contained `/auth/login`, so `GET /posts/1?x=/auth/login` returned data with no token. The check now compares the pathname only.
- **Browser clients with `--auth`.** CORS is registered before the auth middleware and `OPTIONS` is always allowed. Previously every preflight was answered `401` with no `Access-Control-*` headers, which made the server unusable from a browser.
- **`PATCH` on a top-level object** stored `{item: {...old}, ...body}` instead of merging. `PATCH /profile` now merges into the object.
- **Failed login** answered `200` with `{status_code: 401}`. It answers `401` now, with the same `statusCode` field used everywhere else.
- **Login response** no longer echoes the stored `password`.
- **Logout** performed a `PUT`-semantics update with `{username, password}`, deleting every other field of the user record (name, avatar, ...). It now only clears `token`, and supports `POST` (GET kept for compatibility).
- **Dead error branch.** `if (result !== undefined)` was always true because the service returns error objects too; failed writes were reported as success.
- **String foreign keys.** `postId: "1"` was never nullified on delete while `postId: 1` was. All relation comparisons now normalise ids.
- **`*Id` and array fields** were rejected as invalid references whenever the target collection did not exist, which made `externalId` or `tags: [...]` unusable. Validation is skipped when there is no collection to validate against.
- **Malformed JSON** bodies returned `500`; they return `400`.
- **`-o` mode** returned `{"StatusCode": 200}` (capital S) for `PUT`/`PATCH` on an object.
- **`observer`** did not reset its `writing` flag when a write threw, which silently disabled file watching until restart.
- **Write failures** left the mutated record in memory and served it afterwards. The in-memory state is reloaded from disk on a failed write.
- **`create`** stored a string `id` when the client sent one; ids are normalised to integers and non-numeric ids are rejected with `400`.
- **Id generation** deep-cloned and sorted the whole collection on every `POST` (20 ms per call at 50k records). It is a single pass now.
- Startup renumbering of non-integer ids no longer silently rewrites them: the reason is printed as a warning.

### Added

- Request body limit of 10 MB (`413`), streaming without buffering past the cap.
- `app.onError` handler: JSON error bodies, no stack traces when `NODE_ENV=production`.
- Graceful shutdown on `SIGINT`/`SIGTERM`, closing the HTTP server and the file watcher.
- `unhandledRejection` logging.
- Library entry point (`lib/index.js`) exporting `createApp`, `Service`, `Observer` and the types.
- `npm run typecheck`, `npm run lint:fix`.

### Restored from `0.1.15` - `0.1.22`

Those releases were published from the `0.1.x` branch, which was never merged into
`main`. Publishing `0.2.0` from `main` alone would have removed them again, so
they are ported back here:

- **Login with `email`.** `email` and `username` are both accepted, so a client
  written against `0.1.22` keeps working and so does one written against `0.1.14`.
- **`_like` operator.** Case-insensitive substring match, with `*` for
  prefix/suffix (`title_like=hello`, `hello*`, `*hello`, `*hello*`).
- **Pagination fields.** `current`, `first_url`, `prev_url`, `next_url`,
  `last_url`; the `*_url` values are the request URL with `_page` swapped, so
  other query parameters survive.

### Changed

- **Node.js >= 20.6** (the test runner uses `node --import`).
- `milliparsec` is replaced by a small built-in body parser (limit + `400` on bad JSON).
- Token generation uses `crypto.randomBytes` instead of `Math.random`.
- `eslint` is a declared dev dependency; the lint script passes with 0 errors (it had 693).
- Tests type-check (`tsconfig.eslint.json`) and assert response bodies, not just status codes: 92 → 111 tests.

### Removed

- `bin` (46 MB compiled executable) and the stale `dist/` directory from the repository.
- `test.js`, `test.http` (ad-hoc scripts, superseded by `src/*.test.ts`).
- Unused dev dependencies: `chai`, `chai-http`, `mocha`, `concurrently`, `@tailwindcss/typography`.

## [0.1.14]

- Logout endpoint, `--delay`, `--try-server`, `--auth`, `--path`, `--return-object`.
