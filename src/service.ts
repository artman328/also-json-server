import { getProperty } from 'dot-prop'
import inflection from 'inflection'
import { Low } from 'lowdb'
import sortOn from 'sort-on'

export type Item = Record<string, unknown>

export type Data = Record<string, Item[] | Item>

export function isItem(obj: unknown): obj is Item {
  return typeof obj === 'object' && obj !== null
}

export function isData(obj: unknown): obj is Record<string, Item[]> {
  if (typeof obj !== 'object' || obj === null) {
    return false
  }

  const data = obj as Record<string, unknown>
  return Object.values(data).every(
    (value) => Array.isArray(value) && value.every((item) => isItem(item)),
  )
}

export function isEmptyObject(obj: object): boolean {
  return Object.keys(obj).length === 0
}

// Ids are integers by design, but data files in the wild carry them as strings
// ("1") or even numbers as strings. Compare on the string form so that a
// foreign key is matched no matter how it was written.
function sameId(left: unknown, right: unknown): boolean {
  if (left === undefined || left === null) return false
  if (right === undefined || right === null) return false
  return String(left) === String(right)
}

function toId(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }

  const parsed = Number.parseInt(String(value), 10)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function idExists(items: Item[], id: unknown): boolean {
  if (id === undefined || id === null) return false
  return items.some((item) => sameId(item['id'], id))
}

enum Condition {
  lt = 'lt',
  lte = 'lte',
  gt = 'gt',
  gte = 'gte',
  ne = 'ne',
  like = 'like',
  default = '',
}

function isCondition(value: string): value is Condition {
  return Object.values<string>(Condition).includes(value)
}

export type PaginatedItems = {
  first: number
  first_url: string | null
  prev: number | null
  prev_url: string | null
  current: number
  next: number | null
  next_url: string | null
  last: number
  last_url: string | null
  pages: number
  items: number
  data: Item[]
}

// Rewrite one query parameter of a request URL, keeping the path and every
// other parameter untouched. Used to build the *_url links of a paginated
// response.
function withQueryParam(url: string, name: string, value: string): string {
  const [path = '', queryString = ''] = url.split('?')
  const params = new URLSearchParams(queryString)
  params.set(name, value)
  return `${path}?${params.toString()}`
}

function ensureArray(arg: string | string[] = []): string[] {
  return Array.isArray(arg) ? arg : [arg]
}

function embed(db: Low<Data>, name: string, item: Item, related: string): Item {
  // like ?_embed=post (one-to-many, from the "many" side)
  if (inflection.singularize(related) === related) {
    const relatedData = db.data[inflection.pluralize(related)]
    if (!Array.isArray(relatedData)) {
      return item
    }

    const foreignKey = `${related}Id`
    const relatedItem = relatedData.find((candidate) =>
      sameId(candidate['id'], item[foreignKey]),
    )
    return { ...item, [related]: relatedItem }
  }

  // many-to-many: the item itself holds an array of related ids
  const relatedProperty = related
  const ownIds = item[relatedProperty]
  if (Array.isArray(ownIds)) {
    const relatedData = db.data[related]
    if (!Array.isArray(relatedData)) {
      return item
    }

    const wanted = new Set(ownIds.map((id) => String(id)))
    const relatedItems = relatedData.filter((candidate) =>
      wanted.has(String(candidate['id'])),
    )
    return { ...item, [related]: relatedItems }
  }

  // many-to-many: the related side holds an array of this item's ids
  const reverseData = db.data[related]
  if (Array.isArray(reverseData)) {
    const relatedItems = reverseData.filter(
      (candidate) =>
        Array.isArray(candidate[name]) &&
        (candidate[name] as unknown[]).some((id) => sameId(id, item['id'])),
    )
    if (relatedItems.length > 0) {
      const cleaned = structuredClone(relatedItems)
      for (const candidate of cleaned) {
        delete candidate[name]
      }

      return { ...item, [related]: cleaned }
    }
  }

  // one-to-many: the related side holds a foreign key pointing at this item
  const relatedData = db.data[related]
  if (!Array.isArray(relatedData)) {
    return item
  }

  const foreignKey = `${inflection.singularize(name)}Id`
  const relatedItems = relatedData.filter((candidate) =>
    sameId(candidate[foreignKey], item['id']),
  )

  return { ...item, [related]: relatedItems }
}

function nullifyForeignKey(db: Low<Data>, name: string, id: string) {
  const foreignKey = `${inflection.singularize(name)}Id`

  for (const [key, items] of Object.entries(db.data)) {
    // Skip the collection we just deleted from
    if (key === name) continue
    if (!Array.isArray(items)) continue

    for (const item of items) {
      if (sameId(item[foreignKey], id)) {
        item[foreignKey] = null
      }
    }
  }
}

function deleteManyToManyRel(db: Low<Data>, name: string, id: string) {
  for (const items of Object.values(db.data)) {
    if (!Array.isArray(items)) continue

    for (const item of items) {
      const value = item[name]
      if (!Array.isArray(value)) continue

      item[name] = value.filter((relatedId) => !sameId(relatedId, id))
    }
  }
}

function deleteDependents(db: Low<Data>, name: string, dependents: string[]) {
  const foreignKey = `${inflection.singularize(name)}Id`

  for (const [key, items] of Object.entries(db.data)) {
    if (key === name || !dependents.includes(key)) continue
    if (!Array.isArray(items)) continue

    // Only records whose foreign key was just nullified are removed
    db.data[key] = items.filter((item) => item[foreignKey] !== null)
  }
}

export function getAvailableId(items: Item[]): number {
  let max = 0
  for (const item of items) {
    const value = toId(item['id'])
    if (value !== undefined && value > max) max = value
  }

  return max > 0 ? max + 1 : 1
}

// Ensure every item in a collection has an integer id, in two O(n) passes.
// The old implementation called getAvailableId() per item, and that function
// deep-cloned and sorted the whole collection each time: O(n^2 log n).
function fixItemsIds(items: Item[]) {
  let max = 0
  const withoutId: Item[] = []
  const renamed: string[] = []

  for (const item of items) {
    const raw = item['id']
    if (raw === undefined || raw === null) {
      withoutId.push(item)
      continue
    }

    const numeric = toId(raw)
    if (numeric === undefined) {
      if (renamed.length < 5) renamed.push(String(raw))
      withoutId.push(item)
      continue
    }

    if (numeric > max) max = numeric
    item['id'] = numeric
  }

  for (const item of withoutId) {
    max += 1
    item['id'] = max
  }

  if (renamed.length > 0) {
    process.emitWarning(
      `Non-integer id(s) replaced by generated ids: ${renamed.join(', ')}. ` +
        'Ids must be integers in this data file.',
    )
  }
}

function fixAllItemsIds(data: Data) {
  for (const value of Object.values(data)) {
    if (Array.isArray(value)) {
      fixItemsIds(value)
    }
  }
}

export class Service {
  #db: Low<Data>

  return_object = false

  constructor(db: Low<Data>) {
    fixAllItemsIds(db.data)
    this.#db = db
  }

  #get(name: string): Item[] | Item | undefined {
    return this.#db.data[name]
  }

  /**
   * Persist the in-memory state.
   *
   * The old code mutated memory and then awaited `write()`. When the write
   * failed (EACCES, ENOSPC, ...) the API answered 500 while the mutated record
   * was still served by subsequent GETs. Reload from disk on failure so memory
   * matches what is actually persisted.
   */
  async #commit(): Promise<void> {
    try {
      await this.#db.write()
    } catch (error) {
      try {
        await this.#db.read()
      } catch {
        // Disk is unreachable; keep serving what we have rather than crash.
      }

      throw error
    }
  }

  has(name: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.#db.data, name)
  }

  // The identifier may be either the `email` or the `username` field of a user
  // record. Releases up to 0.1.22 logged in with `email` only, while earlier
  // ones used `username`, so both are accepted here and a record that carries
  // both keeps working whichever one a client sends.
  login(identifier: string, password: string): { result: boolean; user: Item } {
    const users = this.#db.data['users']
    if (!Array.isArray(users)) {
      return { result: false, user: {} }
    }

    const user = users.find(
      (candidate) =>
        (String(candidate['email']) === identifier ||
          String(candidate['username']) === identifier) &&
        String(candidate['password']) === password,
    )

    return user ? { result: true, user } : { result: false, user: {} }
  }

  checkToken(token: string): { result: boolean; user: Item } {
    const users = this.#db.data['users']
    if (!Array.isArray(users) || token === '') {
      return { result: false, user: {} }
    }

    const user = users.find(
      (candidate) =>
        typeof candidate['token'] === 'string' && candidate['token'] === token,
    )

    return user ? { result: true, user } : { result: false, user: {} }
  }

  // return invalid relations (unknown foreign keys / unknown related ids)
  invalidRels(item: Item): Record<string, unknown> {
    const rels: Record<string, unknown> = {}

    for (const key of Object.keys(item)) {
      const value = item[key]

      // foreign key, e.g. postId -> posts
      if (key.endsWith('Id')) {
        const collection = inflection.pluralize(key.slice(0, -2))
        const relatedItems = this.#db.data[collection]

        // A collection that does not exist cannot be validated against, and a
        // field ending in "Id" is not necessarily a relation (`externalId`,
        // `deviceId`, ...). Skip instead of rejecting the request.
        if (!Array.isArray(relatedItems)) continue

        if (!relatedItems.some((candidate) => sameId(candidate['id'], value))) {
          rels[key] = value
        }

        continue
      }

      // many-to-many: an array of related ids
      if (Array.isArray(value)) {
        const relatedItems = this.#db.data[key]
        if (!Array.isArray(relatedItems)) continue

        const existing = new Set(
          relatedItems.map((candidate) => String(candidate['id'])),
        )
        const missing = value.filter((id) => !existing.has(String(id)))
        if (missing.length > 0) rels[key] = missing
      }
    }

    return rels
  }

  findById(
    name: string,
    id: string,
    query: { _embed?: string[] | string },
  ): Item | undefined {
    const value = this.#get(name)

    if (Array.isArray(value)) {
      let item = value.find((candidate) => sameId(candidate['id'], id))
      for (const related of ensureArray(query._embed)) {
        if (item !== undefined) item = embed(this.#db, name, item, related)
      }

      if (item) {
        return this.return_object
          ? { statusCode: 200, message: 'Found', data: item }
          : item
      }
    }

    return this.return_object
      ? { statusCode: 404, message: 'Not found', data: null }
      : undefined
  }

  find(
    name: string,
    query: {
      [key: string]: unknown
      _embed?: string | string[]
      _sort?: string
      _start?: number
      _end?: number
      _limit?: number
      _page?: number
      _per_page?: number
    } = {},
    reqUrl = '',
  ): Item[] | PaginatedItems | Item | undefined {
    let items = this.#get(name)

    if (items === undefined) {
      return this.return_object
        ? { statusCode: 404, message: 'Not found', data: items }
        : items
    }

    if (!Array.isArray(items) || items.length === 0) {
      return this.return_object
        ? { statusCode: 200, message: 'Success', data: items }
        : items
    }

    // Include
    for (const related of ensureArray(query._embed)) {
      items = items.map((item) => embed(this.#db, name, item, related))
    }

    // Return list if no query params
    if (Object.keys(query).length === 0) {
      return this.return_object
        ? { statusCode: 200, message: 'Success', data: items }
        : items
    }

    // Convert query params to conditions
    const conds: Record<string, [Condition, string | string[]]> = {}
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || typeof value !== 'string') {
        continue
      }

      const re = /_(lt|lte|gt|gte|ne|like)$/
      const op = re.exec(key)?.at(1)
      if (op && isCondition(op)) {
        const field = key.replace(re, '')
        conds[field] = [op, value]
        continue
      }

      if (
        [
          '_embed',
          '_sort',
          '_start',
          '_end',
          '_limit',
          '_page',
          '_per_page',
        ].includes(key)
      ) {
        continue
      }
      conds[key] = [Condition.default, value]
    }

    // Loop through conditions and filter items
    const res = items.filter((item: Item) => {
      for (const [key, [op, paramValue]] of Object.entries(conds)) {
        if (!paramValue || Array.isArray(paramValue)) continue

        // https://github.com/sindresorhus/dot-prop/issues/95
        const itemValue: unknown = getProperty(item, key)
        switch (op) {
          // item_gt=value
          case Condition.gt: {
            if (
              !(
                typeof itemValue === 'number' &&
                itemValue > Number.parseInt(paramValue, 10)
              )
            ) {
              return false
            }
            break
          }
          // item_gte=value
          case Condition.gte: {
            if (
              !(
                typeof itemValue === 'number' &&
                itemValue >= Number.parseInt(paramValue, 10)
              )
            ) {
              return false
            }
            break
          }
          // item_lt=value
          case Condition.lt: {
            if (
              !(
                typeof itemValue === 'number' &&
                itemValue < Number.parseInt(paramValue, 10)
              )
            ) {
              return false
            }
            break
          }
          // item_lte=value
          case Condition.lte: {
            if (
              !(
                typeof itemValue === 'number' &&
                itemValue <= Number.parseInt(paramValue, 10)
              )
            ) {
              return false
            }
            break
          }
          // item_ne=value
          case Condition.ne: {
            if (!(itemValue != paramValue)) return false
            break
          }
          // item_like=value  (*value* contains, *value suffix, value* prefix)
          case Condition.like: {
            if (typeof itemValue !== 'string') return false

            const haystack = itemValue.toLowerCase()
            const needle = paramValue.toLowerCase()

            if (needle.startsWith('*') && needle.endsWith('*')) {
              if (!haystack.includes(needle.slice(1, -1))) return false
            } else if (needle.startsWith('*')) {
              if (!haystack.endsWith(needle.slice(1))) return false
            } else if (needle.endsWith('*')) {
              if (!haystack.startsWith(needle.slice(0, -1))) return false
            } else if (!haystack.includes(needle)) {
              return false
            }
            break
          }
          // item=value
          case Condition.default: {
            if (!(itemValue == paramValue)) return false
          }
        }
      }
      return true
    })

    // Sort
    const sort = query._sort ?? ''
    const sorted = sortOn(res, sort.split(','))

    // Slice
    const start = query._start
    const end = query._end
    const limit = query._limit
    if (start !== undefined) {
      const sliced =
        end === undefined
          ? sorted.slice(start, start + (limit ?? 0))
          : sorted.slice(start, end)
      return this.return_object
        ? { statusCode: 200, message: 'Success', data: sliced }
        : sliced
    }

    if (limit !== undefined) {
      const sliced = sorted.slice(0, limit)
      return this.return_object
        ? { statusCode: 200, message: 'Success', data: sliced }
        : sliced
    }

    // Paginate
    let page = query._page
    const perPage = query._per_page ?? 10
    if (page) {
      const total = sorted.length
      const pages = Math.ceil(total / perPage)

      // Ensure page is within the valid range
      page = Math.max(1, Math.min(page, pages))

      const begin = (page - 1) * perPage
      const data = sorted.slice(begin, begin + perPage)

      const first = 1
      const prev = page > 1 ? page - 1 : null
      const next = page < pages ? page + 1 : null
      const last = pages
      const url = (target: number) =>
        reqUrl === '' ? null : withQueryParam(reqUrl, '_page', String(target))

      return {
        statusCode: 200,
        message: 'Success',
        first,
        first_url: url(first),
        prev,
        prev_url: prev === null ? null : url(prev),
        current: page,
        next,
        next_url: next === null ? null : url(next),
        last,
        last_url: url(last),
        pages,
        items: total,
        data,
      }
    }

    return this.return_object
      ? { statusCode: 200, message: 'Success', data: sorted }
      : sorted
  }

  async create(name: string, data: Item = {}): Promise<Item | undefined> {
    const items = this.#get(name)
    if (items === undefined) return { statusCode: 404, message: 'Not found' }
    if (!Array.isArray(items)) {
      return { statusCode: 400, message: 'Bad request: not for an object' }
    }

    const { id: providedId, ...rest } = data
    let id: number
    if (providedId === undefined || providedId === null) {
      id = getAvailableId(items)
    } else {
      const numeric = toId(providedId)
      if (numeric === undefined) {
        return {
          statusCode: 400,
          message: `Bad request: id must be an integer, got "${String(
            providedId,
          )}"`,
          data,
        }
      }

      if (idExists(items, numeric)) {
        return {
          statusCode: 400,
          message: `Bad request: id (${numeric}) exists`,
          data,
        }
      }

      // Normalize: the client used to be able to store id "99" as a string,
      // which then never matched the integer foreign keys pointing at it.
      id = numeric
    }

    const invalid_rels = this.invalidRels(rest)
    let msg = ''
    if (!isEmptyObject(invalid_rels)) {
      for (const key of Object.keys(invalid_rels)) {
        msg += `${key}: ${String(invalid_rels[key])}, `
      }

      msg = msg.slice(0, -2)
      return {
        statusCode: 400,
        message: `Bad request: invalid references [ ${msg} ]`,
        data,
      }
    }

    const item: Item = { id, ...rest }
    items.push(item)

    await this.#commit()
    return this.return_object
      ? { statusCode: 201, message: 'Record created', data: item }
      : item
  }

  async #updateOrPatch(
    name: string,
    body: Item = {},
    isPatch: boolean,
  ): Promise<Item | undefined> {
    const item = this.#get(name)
    // only for an object, not for a list
    if (item === undefined || Array.isArray(item)) {
      return { statusCode: 404, message: 'Not found', data: null }
    }

    // `{ item, ...body }` used to store the previous object under an `item`
    // key instead of merging it: PATCH /profile produced
    // `{item: {...old}, ...body}`.
    const nextItem = isPatch ? { ...item, ...body } : body
    this.#db.data[name] = nextItem

    await this.#commit()
    return this.return_object
      ? { statusCode: 200, message: 'Update success', data: nextItem }
      : nextItem
  }

  async #updateOrPatchById(
    name: string,
    id: string,
    body: Item = {},
    isPatch: boolean,
  ): Promise<Item | undefined> {
    const items = this.#get(name)
    if (items === undefined || !Array.isArray(items)) {
      return { statusCode: 404, message: 'Not found', data: null }
    }

    const item = items.find((candidate) => sameId(candidate['id'], id))
    if (!item) return { statusCode: 404, message: 'Not found', data: null }

    const invalid_rels = this.invalidRels(body)
    let msg = ''
    if (!isEmptyObject(invalid_rels)) {
      for (const key of Object.keys(invalid_rels)) {
        msg += `${key}: ${String(invalid_rels[key])}, `
      }

      msg = msg.slice(0, -2)
      return {
        statusCode: 400,
        message: `Bad request: invalid references [ ${msg} ]`,
        data: body,
      }
    }

    const nextItem = isPatch
      ? { ...item, ...body, id: toId(id) ?? item['id'] }
      : { ...body, id: toId(id) ?? item['id'] }
    items.splice(items.indexOf(item), 1, nextItem)

    await this.#commit()
    return this.return_object
      ? { statusCode: 200, message: 'Update success', data: nextItem }
      : nextItem
  }

  async update(name: string, body: Item = {}): Promise<Item | undefined> {
    return this.#updateOrPatch(name, body, false)
  }

  async patch(name: string, body: Item = {}): Promise<Item | undefined> {
    return this.#updateOrPatch(name, body, true)
  }

  async updateById(
    name: string,
    id: string,
    body: Item = {},
  ): Promise<Item | undefined> {
    return this.#updateOrPatchById(name, id, body, false)
  }

  async patchById(
    name: string,
    id: string,
    body: Item = {},
  ): Promise<Item | undefined> {
    return this.#updateOrPatchById(name, id, body, true)
  }

  async destroyById(
    name: string,
    id: string,
    dependent?: string | string[],
  ): Promise<Item | undefined> {
    const items = this.#get(name)
    if (items === undefined || !Array.isArray(items)) {
      return { statusCode: 404, message: 'Not found', data: null }
    }

    const item = items.find((candidate) => sameId(candidate['id'], id))
    if (item === undefined) {
      return { statusCode: 404, message: 'Not found', data: null }
    }

    items.splice(items.indexOf(item), 1)

    // for one-to-many
    nullifyForeignKey(this.#db, name, id)
    deleteDependents(this.#db, name, ensureArray(dependent))

    // for many-to-many
    deleteManyToManyRel(this.#db, name, id)

    await this.#commit()
    return this.return_object
      ? { statusCode: 200, message: 'Delete success', data: item }
      : item
  }

  async destroyObject(name: string) {
    const item = this.#get(name)
    // only for an object, not for a list
    if (item === undefined || Array.isArray(item)) {
      return { statusCode: 404, message: 'Not found', data: null }
    }

    const deleted = structuredClone(item)
    delete this.#db.data[name]

    await this.#commit()
    return this.return_object
      ? { statusCode: 200, message: 'Delete success', data: deleted }
      : deleted
  }
}
