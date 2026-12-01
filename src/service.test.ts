import assert from 'node:assert/strict'
import test from 'node:test'

import { Low, Memory } from 'lowdb'

import {
  Data,
  getAvailableId,
  Item,
  PaginatedItems,
  Service,
} from './service.js'

const defaultData = { posts: [], comments: [], object: {} }
const adapter = new Memory<Data>()
const db = new Low<Data>(adapter, defaultData)
const service = new Service(db)

const POSTS = 'posts'
const COMMENTS = 'comments'
const OBJECT = 'object'
const CONTACTS = 'contacts'
const GROUPS = 'groups'

const UNKNOWN_RESOURCE = 'xxx'
const UNKNOWN_ID = 'xxx'

const post1 = {
  id: 1,
  title: 'a',
  views: 100,
  author: { name: 'foo' },
  tags: ['foo', 'bar'],
}
const post2 = {
  id: 2,
  title: 'b',
  views: 200,
  author: { name: 'bar' },
  tags: ['bar'],
}
const post3 = {
  id: 3,
  title: 'c',
  views: 300,
  author: { name: 'baz' },
  tags: ['foo'],
}
const comment1 = { id: 1, title: 'a', postId: 1 }
const items = 3

// contacts_groups:[
//   {id:"1",contactId:"1",groupId:"1"},
//   {id:"1",contactId:"1",groupId:"2"},
//   {id:"1",contactId:"2",groupId:"2"},
//   {id:"1",contactId:"4",groupId:"1"},
//   {id:"1",contactId:"5",groupId:"2"},
// ],

const contact1 = {
  id: 1,
  name: 'Bill',
  mobile: '(555)1234-5678',
  groups: [1, 2],
}
const contact2 = {
  id: 2,
  name: 'Tracy',
  mobile: '(555)1234-1123',
  groups: [2],
}
const contact3 = {
  id: 3,
  name: 'Tina',
  mobile: '(555)1234-9627',
  groups: [],
}
const contact4 = {
  id: 4,
  name: 'Ben',
  mobile: '(555)1234-2389',
  groups: [1],
}
const contact5 = {
  id: 5,
  name: 'Jack',
  mobile: '(555)1234-6145',
  groups: [2],
}

const contact_1 = {
  id: 1,
  name: 'Bill',
  mobile: '(555)1234-5678',
}
const contact_2 = {
  id: 2,
  name: 'Tracy',
  mobile: '(555)1234-1123',
}
const contact_4 = {
  id: 4,
  name: 'Ben',
  mobile: '(555)1234-2389',
}
const contact_5 = {
  id: 5,
  name: 'Jack',
  mobile: '(555)1234-6145',
}

const group1 = {
  id: 1,
  name: 'Collegue',
}
const group2 = {
  id: 2,
  name: 'Friend',
}
const group3 = {
  id: 3,
  name: 'Family',
}

// const member1 = {id: "1", name:"Jackie",clubs:["1","3"]}
// const member2 = {id: "2", name:"Lexi",clubs:["2"]}
// const member3 = {id: "3", name:"Michael",clubs:["2","3"]}
// const member4 = {id: "4", name:"Billy",clubs:["1","2"]}
// const member5 = {id: "5", name:"Jane",clubs:["1"]}

// const member_1 = {id: "1", name:"Jackie"}
// const member_2 = {id: "2", name:"Lexi"}
// const member_3 = {id: "3", name:"Michael"}
// const member_4 = {id: "4", name:"Billy"}
// const member_5 = {id: "5", name:"Jane"}

// const club1 = {id: "1", name:"Tennis"}
// const club2 = {id: "2", name: "Swiming"}
// const club3 = {id: "3", name: "Yuga"}

const obj = {
  f1: 'foo',
}

function reset() {
  db.data = structuredClone({
    posts: [post1, post2, post3],
    comments: [comment1],
    contacts: [contact1, contact2, contact3, contact4, contact5],
    groups: [group1, group2, group3],

    // members: [
    //   member1,
    //   member2,
    //   member3,
    //   member4,
    //   member5
    // ],
    // clubs: [
    //   club1,
    //   club2,
    //   club3
    // ],
    object: obj,
  })
}

await test('constructor', () => {
  const defaultData = { posts: [{ id: 1 }, {}], object: {} } satisfies Data
  const db = new Low<Data>(adapter, defaultData)
  new Service(db)
  if (Array.isArray(db.data['posts'])) {
    const id0 = db.data['posts']?.at(0)?.['id']
    const id1 = db.data['posts']?.at(1)?.['id']
    assert.ok(
      typeof id1 === 'number' && id1 === 2,
      `id should be a number but was: ${String(id1)}`,
    )
    assert.ok(
      typeof id0 === 'number' && id0 === 1,
      `id should not change if already set but was: ${String(id0)}`,
    )
  }
})

await test('findById', () => {
  reset()
  if (!Array.isArray(db.data?.[POSTS]))
    throw new Error('posts should be an array')
  assert.deepEqual(service.findById(POSTS, '1', {}), db.data?.[POSTS]?.[0])
  assert.equal(service.findById(POSTS, UNKNOWN_ID, {}), undefined)
  assert.deepEqual(service.findById(POSTS, '1', { _embed: ['comments'] }), {
    ...post1,
    comments: [comment1],
  })
  assert.deepEqual(service.findById(COMMENTS, '1', { _embed: ['post'] }), {
    ...comment1,
    post: post1,
  })
  assert.equal(service.findById(UNKNOWN_RESOURCE, '1', {}), undefined)
})

await test('find', async (t) => {
  const arr: {
    data?: Data
    name: string
    params?: Parameters<Service['find']>[1]
    res: Item | Item[] | PaginatedItems | undefined
    error?: Error
  }[] = [
    {
      name: POSTS,
      res: [post1, post2, post3],
    },
    {
      name: POSTS,
      params: { id: post1.id.toString() },
      res: [post1],
    },
    {
      name: POSTS,
      params: { id: UNKNOWN_ID },
      res: [],
    },
    {
      name: POSTS,
      params: { views: post1.views.toString() },
      res: [post1],
    },
    {
      name: POSTS,
      params: { 'author.name': post1.author.name },
      res: [post1],
    },
    {
      name: POSTS,
      params: { 'tags[0]': 'foo' },
      res: [post1, post3],
    },
    {
      name: POSTS,
      params: { id: UNKNOWN_ID, views: post1.views.toString() },
      res: [],
    },
    {
      name: POSTS,
      params: { views_ne: post1.views.toString() },
      res: [post2, post3],
    },
    {
      name: POSTS,
      params: { views_lt: (post1.views + 1).toString() },
      res: [post1],
    },
    {
      name: POSTS,
      params: { views_lt: post1.views.toString() },
      res: [],
    },
    {
      name: POSTS,
      params: { views_lte: post1.views.toString() },
      res: [post1],
    },
    {
      name: POSTS,
      params: { views_gt: post1.views.toString() },
      res: [post2, post3],
    },
    {
      name: POSTS,
      params: { views_gt: (post1.views - 1).toString() },
      res: [post1, post2, post3],
    },
    {
      name: POSTS,
      params: { views_gte: post1.views.toString() },
      res: [post1, post2, post3],
    },
    {
      data: { posts: [post3, post1, post2] },
      name: POSTS,
      params: { _sort: 'views' },
      res: [post1, post2, post3],
    },
    {
      data: { posts: [post3, post1, post2] },
      name: POSTS,
      params: { _sort: '-views' },
      res: [post3, post2, post1],
    },
    {
      data: { posts: [post3, post1, post2] },
      name: POSTS,
      params: { _sort: '-views,id' },
      res: [post3, post2, post1],
    },

    {
      name: POSTS,
      params: { _start: 0, _end: 2 },
      res: [post1, post2],
    },
    {
      name: POSTS,
      params: { _start: 1, _end: 3 },
      res: [post2, post3],
    },
    {
      name: POSTS,
      params: { _start: 0, _limit: 2 },
      res: [post1, post2],
    },
    {
      name: POSTS,
      params: { _start: 1, _limit: 2 },
      res: [post2, post3],
    },
    {
      name: POSTS,
      params: { _page: 1, _per_page: 2 },
      res: {
        statusCode: 200,
        message: 'Success',
        first: 1,
        first_url: null,
        prev: null,
        prev_url: null,
        current: 1,
        next: 2,
        next_url: null,
        last: 2,
        last_url: null,
        pages: 2,
        items,
        data: [post1, post2],
      },
    },
    {
      name: POSTS,
      params: { _page: 2, _per_page: 2 },
      res: {
        statusCode: 200,
        message: 'Success',
        first: 1,
        first_url: null,
        prev: 1,
        prev_url: null,
        current: 2,
        next: null,
        next_url: null,
        last: 2,
        last_url: null,
        pages: 2,
        items,
        data: [post3],
      },
    },
    {
      name: POSTS,
      params: { _page: 3, _per_page: 2 },
      res: {
        statusCode: 200,
        message: 'Success',
        first: 1,
        first_url: null,
        prev: 1,
        prev_url: null,
        current: 2,
        next: null,
        next_url: null,
        last: 2,
        last_url: null,
        pages: 2,
        items,
        data: [post3],
      },
    },
    {
      name: POSTS,
      params: { _page: 2, _per_page: 1 },
      res: {
        statusCode: 200,
        message: 'Success',
        first: 1,
        first_url: null,
        prev: 1,
        prev_url: null,
        current: 2,
        next: 3,
        next_url: null,
        last: 3,
        last_url: null,
        pages: 3,
        items,
        data: [post2],
      },
    },
    {
      name: POSTS,
      params: { _embed: ['comments'] },
      res: [
        { ...post1, comments: [comment1] },
        { ...post2, comments: [] },
        { ...post3, comments: [] },
      ],
    },
    {
      name: COMMENTS,
      params: { _embed: ['post'] },
      res: [{ ...comment1, post: post1 }],
    },
    {
      name: UNKNOWN_RESOURCE,
      res: undefined,
    },
    {
      name: OBJECT,
      res: obj,
    },
    {
      name: CONTACTS,
      params: { _embed: 'groups' },
      res: [
        { ...contact1, groups: [group1, group2] },
        { ...contact2, groups: [group2] },
        { ...contact3, groups: [] },
        { ...contact4, groups: [group1] },
        { ...contact5, groups: [group2] },
      ],
    },
    {
      name: GROUPS,
      params: { _embed: 'contacts' },
      res: [
        { ...group1, contacts: [contact_1, contact_4] },
        { ...group2, contacts: [contact_1, contact_2, contact_5] },
        { ...group3, contacts: [] },
      ],
    },
  ]
  for (const tc of arr) {
    await t.test(`${tc.name} ${JSON.stringify(tc.params)}`, () => {
      if (tc.data) {
        db.data = tc.data
      } else {
        reset()
      }

      assert.deepEqual(service.find(tc.name, tc.params), tc.res)
    })
  }
})

await test('create', async () => {
  reset()
  const post = { title: 'new post' }
  const res = await service.create(POSTS, post)
  assert.equal(res?.['title'], post.title)
  assert.equal(typeof res?.['id'], 'number', 'id should be a number')

  assert.deepEqual(await service.create(UNKNOWN_RESOURCE, post), {
    statusCode: 404,
    message: 'Not found',
  })
})

await test('update', async () => {
  reset()
  const obj = { f1: 'bar' }
  const res = await service.update(OBJECT, obj)
  assert.equal(res, obj)

  assert.deepEqual(
    await service.update(UNKNOWN_RESOURCE, obj),
    { statusCode: 404, message: 'Not found', data: null },
    'should ignore unknown resources',
  )
  assert.deepEqual(
    await service.update(POSTS, { title: 'Post Title' }),
    { statusCode: 404, message: 'Not found', data: null },
    'should ignore arrays',
  )
})

await test('updateById', async () => {
  reset()
  const post = { id: 1, title: 'updated post' }
  const res = await service.updateById(POSTS, post1.id.toString(), post)
  assert.equal(res?.['id'], post1.id, 'id should not change')
  assert.equal(res?.['title'], post.title)

  assert.deepEqual(
    await service.updateById(UNKNOWN_RESOURCE, post1.id.toString(), post),
    { statusCode: 404, message: 'Not found', data: null },
  )
  assert.deepEqual(await service.updateById(POSTS, UNKNOWN_ID, post), {
    statusCode: 404,
    message: 'Not found',
    data: null,
  })
})

await test('patchById', async () => {
  reset()
  const post = { id: '1', title: 'updated post' }
  const res = await service.patchById(POSTS, post1.id.toString(), post)
  assert.notEqual(res, undefined)
  assert.equal(res?.['id'], post1.id)
  assert.equal(res?.['title'], post.title)

  assert.deepEqual(
    await service.patchById(UNKNOWN_RESOURCE, post1.id.toString(), post),
    { statusCode: 404, message: 'Not found', data: null },
  )
  assert.deepEqual(await service.patchById(POSTS, UNKNOWN_ID, post), {
    statusCode: 404,
    message: 'Not found',
    data: null,
  })
})

await test('destroy: destroyed a post will cause foreign keys in comments being set to null', async () => {
  reset()
  const prevLength = Number(db.data?.[POSTS]?.length) || 0
  await service.destroyById(POSTS, post1.id.toString())
  assert.equal(db.data?.[POSTS]?.length, prevLength - 1)
  assert.deepEqual(db.data?.[COMMENTS], [{ ...comment1, postId: null }])
})
await test('destroy: destroyed a post with dependents will delete related comments', async () => {
  reset()
  const prevLength = Number(db.data?.[POSTS]?.length) || 0
  await service.destroyById(POSTS, post1.id.toString(), [COMMENTS])
  assert.equal(db.data[POSTS].length, prevLength - 1)
  assert.equal(db.data[COMMENTS].length, 0)

  assert.deepEqual(
    await service.destroyById(UNKNOWN_RESOURCE, post1.id.toString()),
    { statusCode: 404, message: 'Not found', data: null },
  )
  assert.deepEqual(await service.destroyById(POSTS, UNKNOWN_ID), {
    statusCode: 404,
    message: 'Not found',
    data: null,
  })
})
await test('destroy: destroyed a contact/group will remove many-to-many relationship automatically', async () => {
  reset()
  let prevLength = Number(db.data?.[CONTACTS]?.length) || 0
  await service.destroyById(CONTACTS, contact1.id.toString())
  assert.equal(db.data[CONTACTS].length, prevLength - 1)

  reset()
  prevLength = Number(db.data?.[GROUPS]?.length) || 0
  await service.destroyById(GROUPS, group1.id.toString())
  assert.equal(db.data[GROUPS].length, prevLength - 1)
  let has_id = false
  ;(db.data[CONTACTS] as Item[]).forEach((m) => {
    if ((m['groups'] as string[]).indexOf(group1.id.toString()) !== -1)
      has_id = true
  })
  assert.equal(has_id, false)
})

// ---------------------------------------------------------------------------
// Regression tests
// ---------------------------------------------------------------------------

await test('destroy: a string foreign key is nullified like a numeric one', async () => {
  db.data = structuredClone({
    posts: [{ id: 1 }],
    comments: [{ id: 1, postId: '1' }],
  })
  await service.destroyById('posts', '1')
  assert.deepEqual(db.data['comments'], [{ id: 1, postId: null }])
})

await test('destroy: a string id in a many-to-many array is removed too', async () => {
  db.data = structuredClone({
    contacts: [{ id: 1, groups: [1, 2] }],
    groups: [{ id: 1 }, { id: 2 }],
  })
  await service.destroyById('groups', '1')
  assert.deepEqual(db.data['contacts'], [{ id: 1, groups: [2] }])
})

await test('create: *Id fields are validated only when the collection exists', async () => {
  db.data = structuredClone({ posts: [], users: [{ id: 1 }] })

  const unrelated = await service.create('posts', {
    title: 't',
    externalId: 'abc',
  })
  assert.equal(
    typeof unrelated?.['id'],
    'number',
    'externalId is not a relation',
  )

  const broken = await service.create('posts', { title: 't', userId: 99 })
  assert.equal(broken?.['statusCode'], 400, 'users exists, id 99 does not')
})

await test('create: a non-numeric id is rejected instead of stored as a string', async () => {
  db.data = structuredClone({ posts: [] })
  const res = await service.create('posts', { id: 'abc', title: 't' })
  assert.equal(res?.['statusCode'], 400)

  const numeric = await service.create('posts', { id: '7', title: 't' })
  assert.equal(numeric?.['id'], 7)
})

await test('getAvailableId: no deep clone / sort, order independent', () => {
  const items = [{ id: '9' }, { id: 3 }, { id: '10' }]
  assert.equal(
    getAvailableId(items),
    11,
    'string ids must not be compared lexicographically',
  )
  assert.equal(getAvailableId([]), 1)

  const big = Array.from({ length: 20_000 }, (_, index) => ({ id: index + 1 }))
  const started = performance.now()
  getAvailableId(big)
  const elapsed = performance.now() - started
  assert.ok(
    elapsed < 50,
    `should be a single pass, took ${elapsed.toFixed(1)}ms`,
  )
})

await test('patch: a top-level object is merged, not nested under "item"', async () => {
  db.data = structuredClone({ object: { f1: 'foo', f2: 'bar' } })
  const res = await service.patch('object', { f2: 'baz' })
  assert.deepEqual(res, { f1: 'foo', f2: 'baz' })
  assert.deepEqual(db.data['object'], { f1: 'foo', f2: 'baz' })
})

await test('find: _like matches a case-insensitive substring, * marks prefix/suffix', () => {
  db.data = structuredClone({
    posts: [
      { id: 1, title: 'Hello World' },
      { id: 2, title: 'world of tomorrow' },
      { id: 3, title: 'nowhere' },
      { id: 4, title: 42 },
    ],
  })

  const ids = (query: Record<string, unknown>) =>
    (service.find(POSTS, query) as Item[]).map((item) => item['id'])

  assert.deepEqual(
    ids({ title_like: 'world' }),
    [1, 2],
    'bare value = contains',
  )
  assert.deepEqual(
    ids({ title_like: 'WoRlD' }),
    [1, 2],
    'must be case-insensitive',
  )
  assert.deepEqual(ids({ title_like: 'world*' }), [2], 'value* = prefix')
  assert.deepEqual(ids({ title_like: '*world' }), [1], '*value = suffix')
  assert.deepEqual(ids({ title_like: '*o*' }), [1, 2, 3], '*value* = contains')
  assert.deepEqual(ids({ title_like: 'zzz' }), [])
  assert.deepEqual(
    ids({ title_like: '42' }),
    [],
    'non-string fields never match',
  )
})

await test('find: a paginated response carries current and *_url links', () => {
  db.data = structuredClone({ posts: [post1, post2, post3] })

  const res = service.find(
    POSTS,
    { _page: 2, _per_page: 1 },
    '/posts?_page=2&_per_page=1',
  ) as PaginatedItems

  assert.equal(res.current, 2)
  assert.equal(res.first, 1)
  assert.equal(res.first_url, '/posts?_page=1&_per_page=1')
  assert.equal(res.prev, 1)
  assert.equal(res.prev_url, '/posts?_page=1&_per_page=1')
  assert.equal(res.next, 3)
  assert.equal(res.next_url, '/posts?_page=3&_per_page=1')
  assert.equal(res.last, 3)
  assert.equal(res.last_url, '/posts?_page=3&_per_page=1')

  const firstPage = service.find(
    POSTS,
    { _page: 1, _per_page: 2 },
    '/posts?_page=1&_per_page=2',
  ) as PaginatedItems
  assert.equal(firstPage.prev, null)
  assert.equal(firstPage.prev_url, null, 'no previous page, no url')
})

await test('login: accepts the email or the username field of a user record', () => {
  db.data = structuredClone({
    users: [{ id: 1, email: 'a@b.com', username: 'alice', password: 'secret' }],
  })

  assert.equal(service.login('a@b.com', 'secret').result, true)
  assert.equal(service.login('alice', 'secret').result, true)
  assert.equal(service.login('a@b.com', 'wrong').result, false)
  assert.equal(service.login('nobody', 'secret').result, false)
})
