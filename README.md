# also-json-server

A fork of [json-server](https://github.com/typicode/json-server) — thanks to its author.

On top of json-server it adds:

- one-to-many and many-to-many relations, validated on write, cleaned up on delete
- `--auth`: token based access with login/logout endpoints
- `--path`: mount the API under a prefix such as `/api/v1`
- `--return-object`: wrap every response in `{statusCode, message, data}`
- `--delay auto|<ms>`: simulate network latency
- `--try-server`: generate a sample data file and start immediately
- the data file is re-read whenever it changes on disk, no restart needed

See [CHANGELOG.md](./CHANGELOG.md) for what changed between versions.

## Requirements

Node.js **20.6 or newer**. There is nothing else to install — the database is
the JSON file you pass on the command line.

## Install

```shell
npm install -g also-json-server
```

Or without a global install:

```shell
npx also-json-server db.json
```

## Try the server

Before you write a data file, let the server generate one for you. The file is
called `also-json-server-test-db.json5` and looks like the example further down.

```
also-json-server --try-server
```

The server will start and you can try any request you want.

Each time you start with this option, that file is rewritten in the current
directory, so you always get a fresh data set to play with.

## Usage

Create a data file named `<data_file_name>.json` or `<data_file_name>.json5`, like
the one below (or run with `--try-server` to generate one first).

```json
{
  "users": [
    {
      "id": 1,
      "username": "User1",
      "password": "UserPass1"
    },
    {
      "id": 2,
      "username": "User2",
      "password": "UserPass2"
    }
  ],
  "posts": [
    { "id": 1, "title": "a title", "views": 100 },
    { "id": 2, "title": "another title", "views": 200 }
  ],
  "comments": [
    { "id": 1, "text": "a comment about post 1", "postId": 1 },
    { "id": 2, "text": "another comment about post 1", "postId": 1 }
  ],
  "contacts": [
    {
      "id": 1,
      "name": "Tracy",
      "mobile": "(555)1234-1256",
      "groups": [1, 2]
    },
    {
      "id": 2,
      "name": "Tina",
      "mobile": "(555)2367-1287",
      "groups": [1, 3]
    },
    {
      "id": 3,
      "name": "Bill",
      "mobile": "(555)2589-1134",
      "groups": [1, 2, 3]
    },
    { "id": 4, "name": "Michael", "mobile": "(555)3345-2345", "groups": [] },
    { "id": 5, "name": "Jackie", "mobile": "(555)1123-1123", "groups": [] }
  ],
  "groups": [
    { "id": 1, "name": "Collegue" },
    { "id": 2, "name": "Friend" },
    { "id": 3, "name": "Family" },
    { "id": 4, "name": "Business" }
  ],
  "profile": {
    "name": "typicode"
  }
}
```

<details>

<summary>View db.json5 example</summary>

```json5
{
  users: [
    {
      id: 1,
      username: "User1",
      password: "UserPass1"
    },
    {
      id: 2,
      username: "User2",
      password: "UserPass2"
    },
  ],
  posts: [
    { id: 1, title: "a title", views: 100 },
    { id: 2, title: "another title", views: 200 },
  ],
  comments: [
    { id: 1, text: "a comment about post 1", postId: 1 },
    { id: 2, text: "another comment about post 1", postId: 1 },
  ],
  contacts: [
    { id: 1, name: "Tracy", mobile: "(555)1234-1256", groups: [1, 2] },
    { id: 2, name: "Tina", mobile: "(555)2367-1287", groups: [1, 3] },
    {
      id: 3,
      name: "Bill",
      mobile: "(555)2589-1134",
      groups: [1, 2, 3],
    },
    { id: 4, name: "Michael", mobile: "(555)3345-2345", groups: [] },
    { id: 5, name: "Jackie", mobile: "(555)1123-1123", groups: [] },
  ],
  groups: [
    { id: 1, name: "Collegue" },
    { id: 2, name: "Friend" },
    { id: 3, name: "Family" },
    { id: 4, name: "Business" },
  ],
  profile: {
    name: "typicode",
  },
}
```

You can read more about JSON5 format [here](https://github.com/json5/json5).

</details>

Start the server with it:

```shell
$ also-json-server <data_file_name>.json
```

Get a REST API:

```shell
$ curl http://localhost:3000/posts/1
{
  "id": 1,
  "title": "a title",
  "views": 100
}
```

Three things happen without being asked:

- the endpoints are printed at startup, and `http://localhost:3000/` serves an
  index page listing them;
- the data file is watched: save it from your editor and the next request sees
  the new content — no restart, and no `--watch` flag to remember (watching is
  off when `NODE_ENV=production`);
- an empty data file is replaced with `{}` so the server can start.

Run `also-json-server --help` for a list of options

```shell
Usage: also-json-server [options] <file>

Options:
  -p, --port <port>      Port (default: 3000)
  -h, --host <host>      Host (default: localhost)
  -s, --static <dir>     Static files directory (multiple allowed)
  -a, --auth             Require a token for every request
  -P, --path <path>      Mount every route under a prefix, like /api/v1
  -o, --return-object    Return result as an object with status code, message and data
  -t, --try-server       Generate a data file to try the server
  -d, --delay <auto|ms>  Delay the response for some milliseconds to mimic network latency,
                         "auto" means the time will be in 300~1000 ms randomly for each request.
  --help                 Show this message
  --version              Show version number
```

## Environment variables

| Variable | Effect | Default |
|---|---|---|
| `PORT` | port to listen on, used when `--port` is not given | `3000` |
| `HOST` | host used in the URLs printed at startup | `localhost` |
| `NODE_ENV` | `production` turns off file watching and hides 5xx error messages | unset |

`--host` and `HOST` only change the URLs that get printed. The server itself
binds all interfaces, so to restrict who can reach it, put it behind a proxy or
a firewall rather than relying on `--host`.

## Relationship

Relations come from the shape of your data; there is no schema to declare.

**One-to-many.** Put a foreign key on the "many" side: the singular, lowercase
name of the target collection plus `Id`. In the sample data `comments[].postId`
points at `posts`, and `?postId=1` therefore filters comments by post.

**Many-to-many.** Put an array of ids on one side (or both). By convention the
side with more records holds it: `contacts[].groups = [1, 2]`.

What the server does with them:

| Operation | Behaviour |
|---|---|
| create / update | every referenced id is checked; a missing one answers `400 Bad request: invalid references [ postId: 999 ]` |
| delete the "one" side | foreign keys pointing at the deleted record become `null`, or the rows are deleted too with `?_dependent=comments` |
| delete either side of a many-to-many | the id is removed from the other side's array; the records themselves stay |
| read | `?_embed=comments` inlines the other side (see [Embed Related Records](#embed-related-records)) |

Ids are compared as strings when resolving a relation, so `postId: 1` and
`postId: "1"` both point at post 1.

## Authorization

With `--auth`, every endpoint requires a token except `/` and the login route.
Send it as `Authorization: Bearer <token>` (the `Bearer ` prefix is required), or
as a query parameter `_token=<token>` when you cannot set headers
(`GET /posts?_token=<token>`). The token is returned by a successful login.

When using `--auth`, the data file must have a collection named `users`, and a
user record must have the properties `id`, `password` (plain text) and an
identifier: `email`, `username`, or both.

```shell
# login — email is what 0.1.15 - 0.1.22 documented
curl -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"user1@example.com","password":"UserPass1"}'

# username works too
curl -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"User1","password":"UserPass1"}'

# {
#   "statusCode": 200,
#   "user": { "id": 1, "email": "user1@example.com", "token": "…" }
# }
```

The login response returns the user record as stored, minus `password` — any
extra fields kept on the user (a `name`, an `avatar`, ...) come back too. A wrong
identifier or password answers `401` with
`{"statusCode": 401, "message": "Unauthorized"}`.

Once logged in, use the token:

```shell
curl http://localhost:3000/posts -H "Authorization: Bearer <token>"
curl "http://localhost:3000/posts?_token=<token>"
```

Log out with `POST /auth/logout` (`GET` still works but is deprecated, since it mutates state). Logout only clears the `token` field of the user record; every other field is preserved, and the old token stops working immediately.

```shell
curl -X POST http://localhost:3000/auth/logout -H "Authorization: Bearer <token>"
```

Notes:

- CORS preflight requests (`OPTIONS`) are always allowed, so a browser frontend can talk to the server with `--auth` enabled.
- Static files — `public/` and every `--static` directory — require a token too,
  except the index page `/`.
- Tokens are stored as plain text in the data file and never expire. This is a development tool, not an authentication server.


## Routes

Based on the example `<data_file_name>.json`, you'll get the following routes:

```
GET    /posts
GET    /posts/:id
POST   /posts
PUT    /posts/:id
PATCH  /posts/:id
DELETE /posts/:id

# Same for other collections
```

`PUT`, `PATCH` and `DELETE` without an `:id` only work on object collections such
as `profile`. On an array collection they answer `404`.

```
GET   /profile
PUT   /profile
PATCH /profile
```

Use `--path <path>` to mount everything under a prefix. The value must start
with `/` and may only contain letters, digits, `-` and `/`; a trailing slash is
stripped.

```
also-json-server --path /api/v1
```

gives:

```
GET    /api/v1/posts
GET    /api/v1/posts/:id
POST   /api/v1/posts
PUT    /api/v1/posts/:id
PATCH  /api/v1/posts/:id
DELETE /api/v1/posts/:id

# Same for other collections
```

Everything moves under the prefix, auth endpoints included
(`/api/v1/auth/login`). The index page stays at `/`, and `/posts` answers `404`
once a prefix is set.

## Delay Responses

Use `--delay <auto|ms>` to delay every response and mimic network latency.

`auto` picks a random 300–1000 ms per request. A number is a fixed delay in
milliseconds, capped at 600000 (10 minutes); anything that is neither `auto` nor
a positive number is ignored.

## Response format

By default, requests will return just data.

```json
[
  {"id": 1, "name": "Lexi"},
  ...
]
```

You can use `--return-object` to tell the server to return an object with `statusCode`, `message` and the data properties.

```json
{
  "statusCode": 200,
  "message": "Success",
  "data": [
    {"id": 1, "name": "Lexi"},
    ...
  ]
}
```

Paginated requests (`_page`) always return the envelope, whatever `--return-object` says, because the pagination metadata belongs to the response:

```json
{
  "statusCode": 200,
  "message": "Success",
  "first": 1,
  "first_url": "/posts?_page=1&_per_page=10",
  "prev": 1,
  "prev_url": "/posts?_page=1&_per_page=10",
  "current": 2,
  "next": 3,
  "next_url": "/posts?_page=3&_per_page=10",
  "last": 5,
  "last_url": "/posts?_page=5&_per_page=10",
  "pages": 5,
  "items": 42,
  "data": []
}
```

`first_url`, `prev_url`, `next_url` and `last_url` are the current request URL with
`_page` swapped, so every other query parameter is preserved and the client does
not have to rebuild the URL. `prev_url` and `next_url` are `null` at the ends.

## Errors

Every error carries the HTTP status code and a `statusCode`/`message` body, whether or not `--return-object` is set:

| Status | When |
|---|---|
| 400 | malformed JSON body, empty body, duplicate/invalid `id`, invalid reference |
| 401 | missing or invalid token, wrong credentials, logout without a session |
| 404 | unknown resource or record, unmatched route |
| 413 | body larger than 10 MB |
| 500 | unexpected failure (write error, ...). The message is hidden when `NODE_ENV=production` |

```json
{ "statusCode": 400, "message": "Bad request: id (1) exists", "data": { "id": 1 } }
```

A `400` caused by the submitted body (duplicate id, non-integer id, invalid
reference) echoes that body back in `data`, so you can see what was rejected.

## Params

### Conditions

Append the operator to the field name. No suffix means equality.

| Suffix | Meaning |
|---|---|
| *(none)* | `==` |
| `_lt` | `<` |
| `_lte` | `<=` |
| `_gt` | `>` |
| `_gte` | `>=` |
| `_ne` | `!=` |
| `_like` | case-insensitive substring, with `*` for prefix/suffix |

```
GET /posts?views_gt=9000
GET /posts?title_like=hello       # contains "hello", any case
GET /posts?title_like=hello*      # starts with "hello"
GET /posts?title_like=*hello      # ends with "hello"
GET /posts?title_like=*hello*     # same as the bare form
```

`_like` only matches string fields; a numeric field never matches.

### Range

Slices the array by index. `_end` is exclusive and `_limit` works with or without
`_start`.

- `_start`
- `_end`
- `_limit`

```
GET /posts?_start=10&_end=20
GET /posts?_start=10&_limit=10
GET /posts?_limit=5
```

### Paginate

- `_page`
- `_per_page` (default = 10)

```
GET /posts?_page=1&_per_page=25
```

Range and pagination are different things: range returns a plain array,
pagination returns the envelope shown under [Response format](#response-format).

### Sort

- `_sort=f1,f2`

```
GET /posts?_sort=id,-views
```

### Nested and array fields

- `x.y.z...`
- `x.y.z[i]...`

```
GET /foo?a.b=bar
GET /foo?x.y_lt=100
GET /foo?arr[0]=bar
```

### Embed Related Records

```
# one to many: embed "many" side
GET /posts?_embed=comments
GET /posts/1?_embed=comments

# one to many: embed "one" side
GET /comments?_embed=post

# many to many
GET /contacts?_embed=groups
GET /contacts/1?_embed=groups
GET /groups?_embed=contacts
GET /groups/1?_embed=contacts
```

## Validation of references

A field is treated as a relation when:

- it ends with `Id` and the referenced collection exists (e.g. `postId` → `posts`), or
- it is an array and a collection with the same name exists (e.g. `groups` → `groups`).

References are only validated when the target collection exists. `externalId`, `deviceId` or a `tags` array are therefore accepted and stored as ordinary fields — they are not rejected just because there is no `externals`, `devices` or `tags` collection.

## Delete

```
# foreign keys pointing at the deleted record are set to null
DELETE /posts/1

# cascade delete the 'many' side of a one-to-many
DELETE /posts/1?_dependent=comments

# deleting either side of a many-to-many only removes the relationship,
# the records on the other side stay
DELETE /contacts/1
DELETE /groups/2
```

## Serving static files

If you create a `./public` directory, also-json-server serves its content in
addition to the REST API.

You can also add custom directories with `-s/--static`, repeatable. Relative paths
are resolved from the current working directory.

```sh
also-json-server -s ./static
also-json-server -s ./static -s ./node_modules
```

## Notable differences

- `id` is always an integer and will be generated for you if missing. Ids sent as strings (`"7"`) are converted; a non-numeric id (`"abc"`) is rejected with `400`. Non-integer ids found **in the data file** are renumbered on startup and a warning is printed.
- `_page`/`_per_page` return a paginated envelope, `_start`/`_limit` return a plain array slice
- `PATCH` on a collection object (`/profile`) merges the body into the stored object; `PUT` replaces it
- request bodies are capped at 10 MB (`413` beyond that)
- relations are validated only when the referenced collection exists (see above)

## Upgrading from 0.1.x

`0.2.0` fixes several bugs that changed observable behaviour:

| What | Before | Now |
|---|---|---|
| `POST /auth/login` with bad credentials | `200` + `{status_code: 401}` | `401` + `{statusCode: 401, message}` |
| login response | `{status_code, user}` incl. `password` | `{statusCode, user}`, no `password` |
| `POST /auth/logout` | `GET`, wiped every user field | `POST` (GET still works), only clears `token` |
| `PATCH /profile` | stored `{item: {...old}, ...body}` | merges into the stored object |
| `-o` mode, `PUT`/`PATCH` on an object | `{"StatusCode": 200, ...}` | `{"statusCode": 200, ...}` |
| `POST` with `tags`/`externalId` | `400 invalid references` | accepted |
| `POST` with `id: "abc"` | stored as string | `400` |
| malformed JSON body | `500` | `400` |
| Node.js | >= 18.3 | >= 20.6 |

Everything `0.1.15` - `0.1.22` added still works: logging in with `email`,
the `_like` operator, and the `current` / `first_url` / `prev_url` / `next_url` /
`last_url` pagination fields. That line of releases lived only on the `0.1.x`
branch and was never merged into `main`; it was ported back here before `0.2.0`
was tagged, so upgrading from the published `0.1.22` does not lose anything.

The one thing to check when upgrading from `0.1.22` is the success body of
`POST /auth/login`: it was `{status_code, user}` and is now
`{statusCode, user}`. Clients reading `status_code` need to switch to
`statusCode`, or simply to the HTTP status.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). The short version: `npm install`,
`npm run dev`, `npm test`, `npm run lint`, `npm run build`. The pre-commit hook
runs lint and tests for you.

## License

MIT. See [LICENSE](./LICENSE).

This project is a fork of [json-server](https://github.com/typicode/json-server).
Its upstream copyright notice is kept in [LICENSE](./LICENSE) next to this
project's own, which is what MIT requires for the parts derived from it.

