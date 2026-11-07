/**
 * Маршруты host-половины: ровно два, по точным путям, за guardedServer.
 *
 * Фейковый контекст реализует только те точки, которые плагин реально
 * использует (`inject`, `webServer.register`, `effect`, `get('connection')`,
 * `logger`). Поэтому новый вызов сервиса сломает тест, а не прод: молча
 * «дописать» зависимость от харнесса здесь негде.
 *
 * Проверяется не «код ответа вообще», а контракт с браузерной половиной:
 * на 409 клиент сливает состояния и повторяет запись, поэтому в теле обязаны
 * быть и `rev`, и `state`; на 413 в файле не должно появиться ничего.
 */

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, describe, it } from 'node:test'

import plugin, { Config, apply, inject, name } from '../lib/index.js'
import { documentPath, resolveConfig } from '../lib/store.js'

/** Каталоги, которые надо убрать после теста. */
const scratch = []

afterEach(() => {
  while (scratch.length > 0) rmSync(scratch.pop(), { recursive: true, force: true })
})

/** Свежий временный каталог. */
function freshDir() {
  const directory = mkdtempSync(join(tmpdir(), 'podgroups-host-'))
  scratch.push(directory)
  return directory
}

/** Состояние в том виде, в каком его присылает браузерная половина. */
function clientState(marker = 'A') {
  return {
    v: 1,
    workspaces: {
      ws_1: {
        groups: [{ id: 'pg_1', name: `Группа ${marker}`, color: '#22aa66', children: [] }],
        assignments: { ses_1: 'pg_1' },
        favorites: [],
        pinned: {},
        notes: {},
      },
    },
    settings: { sidebarOpacity: 0.85 },
    seen: { ses_1: 1762490000000 },
    sorts: { ws_1: 'updated' },
  }
}

/** Фейковый ответ node:http: запоминает статус, заголовки и тело. */
function fakeResponse() {
  const captured = { status: 0, headers: null, body: '' }
  return {
    captured,
    headersSent: false,
    writableEnded: false,
    writeHead(status, headers) {
      captured.status = status
      captured.headers = headers ?? null
      this.headersSent = true
      return this
    },
    end(body) {
      captured.body = body ?? ''
      this.writableEnded = true
      return this
    },
  }
}

/**
 * Фейковый запрос: Readable, чтобы `on('data')`/`on('end')` работали как с
 * настоящим IncomingMessage. Строка уходит как есть (битый JSON проверяется
 * именно так), объект — сериализуется.
 */
function fakeRequest(method, url, body) {
  let chunks = []
  if (body !== undefined) {
    chunks = [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  }
  const request = Readable.from(chunks)
  request.method = method
  request.url = url
  request.headers = {}
  return request
}

/** JSON тела ответа. */
function jsonOf(response) {
  return JSON.parse(response.captured.body)
}

/**
 * Собрать плагин против фейкового контекста.
 * @param config - config записи композиции.
 * @param options - `{ connection }` — сервис допуска (null/undefined = нет его).
 * @returns `{ routes, warnings, state, save }`.
 */
function mount(config, options = {}) {
  const routes = []
  const warnings = []
  const logger = { warn: (...args) => warnings.push(args) }
  const webCtx = {
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    effect(run) {
      return run()
    },
    logger,
    get(service) {
      return service === 'connection' ? (options.connection ?? null) : undefined
    },
  }
  const ctx = {
    logger,
    inject(names, callback) {
      assert.deepEqual(names, ['webServer'])
      return callback(webCtx)
    },
  }
  apply(ctx, config)
  return {
    routes,
    warnings,
    stateRoute: routes.find((route) => route.path === '/podgroups/state'),
    saveRoute: routes.find((route) => route.path === '/podgroups/save'),
  }
}

/**
 * Позвать маршрут «state» и вернуть ответ.
 * @param mounted - результат mount.
 * @param method - HTTP-метод.
 */
async function callState(mounted, method = 'GET') {
  const response = fakeResponse()
  await mounted.stateRoute.handler(fakeRequest(method, '/podgroups/state'), response)
  return response
}

/**
 * Позвать маршрут «save» и вернуть ответ.
 * @param mounted - результат mount.
 * @param body - тело (объект или строка).
 * @param method - HTTP-метод.
 */
async function callSave(mounted, body, method = 'POST') {
  const response = fakeResponse()
  await mounted.saveRoute.handler(fakeRequest(method, '/podgroups/save', body), response)
  return response
}

describe('регистрация', () => {
  it('ровно два маршрута по точным путям', () => {
    const mounted = mount({ directory: freshDir() })
    assert.deepEqual(
      mounted.routes.map((route) => `${route.kind} ${route.path}`),
      ['exact /podgroups/state', 'exact /podgroups/save'],
    )
  })

  it('экспорт несёт name, пустой inject, Config и apply', () => {
    assert.equal(name, 'podgroups')
    assert.deepEqual(inject, [])
    assert.equal(typeof Config, 'function')
    assert.equal(plugin.name, 'podgroups')
    assert.deepEqual(plugin.inject, [])
    assert.equal(plugin.Config, Config)
    assert.equal(plugin.apply, apply)
    assert.deepEqual(Object.keys(plugin).sort(), ['Config', 'apply', 'inject', 'name'])
  })
})

describe('GET /podgroups/state', () => {
  it('нет файла — exists false, state null, rev 0', async () => {
    const mounted = mount({ directory: freshDir() })
    const response = await callState(mounted)
    assert.equal(response.captured.status, 200)
    assert.equal(response.captured.headers['cache-control'], 'no-store')
    assert.deepEqual(jsonOf(response), { ok: true, exists: false, rev: 0, savedAt: 0, state: null })
  })

  it('документ с state:null — это «состояния ещё не было», а rev уже есть', async () => {
    const directory = freshDir()
    const spec = resolveConfig({ directory })
    writeFileSync(
      documentPath(spec),
      `${JSON.stringify({ version: 1, rev: 4, savedAt: 777, state: null })}\n`,
      'utf8',
    )
    const mounted = mount({ directory })
    const payload = jsonOf(await callState(mounted))
    assert.deepEqual(payload, { ok: true, exists: false, rev: 4, savedAt: 777, state: null })
  })

  it('чужой метод — 405 с Allow: GET', async () => {
    const mounted = mount({ directory: freshDir() })
    const response = await callState(mounted, 'POST')
    assert.equal(response.captured.status, 405)
    assert.equal(response.captured.headers.allow, 'GET')
  })
})

describe('POST /podgroups/save', () => {
  it('сохраняет и отдаёт новую ревизию; GET возвращает то же состояние', async () => {
    const directory = freshDir()
    const mounted = mount({ directory })
    const state = clientState()

    const saved = await callSave(mounted, { rev: 0, state })
    assert.equal(saved.captured.status, 200)
    const savedPayload = jsonOf(saved)
    assert.equal(savedPayload.ok, true)
    assert.equal(savedPayload.rev, 1)
    assert.equal(typeof savedPayload.savedAt, 'number')
    assert.ok(savedPayload.savedAt > 0)

    const read = jsonOf(await callState(mounted))
    assert.equal(read.ok, true)
    assert.equal(read.exists, true)
    assert.equal(read.rev, 1)
    assert.deepEqual(read.state, state)

    // Долговечность проверяется по диску, а не по ответу: документ хоста — это
    // и есть смысл переезда с localStorage.
    const onDisk = JSON.parse(readFileSync(documentPath(resolveConfig({ directory })), 'utf8'))
    assert.equal(onDisk.version, 1)
    assert.equal(onDisk.rev, 1)
    assert.deepEqual(onDisk.state, state)
  })

  it('устаревшая ревизия — 409 с актуальными rev и state, файл не тронут', async () => {
    const directory = freshDir()
    const mounted = mount({ directory })
    const path = documentPath(resolveConfig({ directory }))

    assert.equal((await callSave(mounted, { rev: 0, state: clientState('A') })).captured.status, 200)
    const before = readFileSync(path)

    const conflict = await callSave(mounted, { rev: 0, state: clientState('B') })
    assert.equal(conflict.captured.status, 409)
    const payload = jsonOf(conflict)
    assert.equal(payload.ok, false)
    assert.equal(payload.error.code, 'conflict')
    assert.equal(typeof payload.error.message, 'string')
    assert.equal(payload.rev, 1, 'клиенту нужна актуальная ревизия для повтора')
    assert.deepEqual(payload.state, clientState('A'), 'клиенту нужно актуальное состояние для слияния')
    assert.equal(typeof payload.savedAt, 'number')

    assert.deepEqual(readFileSync(path), before, 'конфликт не пишет на диск')
  })

  it('негодный ввод — 400 bad-request', async () => {
    const directory = freshDir()
    const mounted = mount({ directory })
    const cases = [
      '{"rev":0,', // битый JSON
      '[]', // тело не объект
      '', // пустое тело
      { state: { v: 1 } }, // rev отсутствует
      { rev: -1, state: { v: 1 } },
      { rev: 1.5, state: { v: 1 } },
      { rev: 0 }, // state отсутствует
      { rev: 0, state: null },
      { rev: 0, state: [] },
      { rev: 0, state: { v: 2 } },
      { rev: 0, state: 'state' },
    ]
    for (const body of cases) {
      const response = await callSave(mounted, body)
      assert.equal(response.captured.status, 400, `тело ${JSON.stringify(body)} должно дать 400`)
      assert.equal(jsonOf(response).error.code, 'bad-request')
    }
    assert.equal(existsSync(documentPath(resolveConfig({ directory }))), false, 'ничего не записано')
  })

  it('состояние сверх потолка — 413, файла нет', async () => {
    const directory = freshDir()
    const mounted = mount({ directory, maxBytes: 64 })
    const response = await callSave(mounted, { rev: 0, state: { v: 1, padding: 'x'.repeat(200) } })
    assert.equal(response.captured.status, 413)
    assert.equal(jsonOf(response).error.code, 'too-large')
    assert.equal(existsSync(documentPath(resolveConfig({ directory }))), false)
  })

  it('тело сверх потолка отвергается до разбора — 413', async () => {
    const directory = freshDir()
    const mounted = mount({ directory, maxBytes: 64 })
    // Запас тела — 64 КиБ; 90 КиБ мусора не должны буферизоваться целиком.
    const huge = `{"rev":0,"state":{"v":1,"padding":"${'x'.repeat(90 * 1024)}"}}`
    const response = await callSave(mounted, huge)
    assert.equal(response.captured.status, 413)
    assert.equal(jsonOf(response).error.code, 'too-large')
    assert.equal(existsSync(documentPath(resolveConfig({ directory }))), false)
  })

  it('чужой метод — 405 с Allow: POST', async () => {
    const mounted = mount({ directory: freshDir() })
    const response = await callSave(mounted, undefined, 'GET')
    assert.equal(response.captured.status, 405)
    assert.equal(response.captured.headers.allow, 'POST')
  })
})

describe('сбой записи', () => {
  it('недоступный каталог — 500 internal и предупреждение в лог, а не 200', async () => {
    const root = freshDir()
    // Каталогом делаем обычный файл: mkdirSync(recursive) поверх него падает,
    // и это единственный способ смоделировать сбой ФС без прав root.
    const notADirectory = join(root, 'state-here')
    writeFileSync(notADirectory, 'not a directory', 'utf8')

    const mounted = mount({ directory: notADirectory })
    const response = await callSave(mounted, { rev: 0, state: clientState() })
    assert.equal(response.captured.status, 500)
    assert.equal(jsonOf(response).error.code, 'internal')
    assert.ok(mounted.warnings.length >= 1, 'о сбое пишут в лог, а не только в ответ')
  })
})

describe('допуск', () => {
  for (const status of [401, 403]) {
    it(`отказ политики ${status}: маршрут не отвечает и не пишет`, async () => {
      const directory = freshDir()
      const mounted = mount(
        { directory },
        { connection: { requestRejection: () => status } },
      )

      const read = await callState(mounted)
      assert.equal(read.captured.status, status)
      assert.equal(jsonOf(read).ok, false)

      const write = await callSave(mounted, { rev: 0, state: clientState() })
      assert.equal(write.captured.status, status)
      assert.equal(jsonOf(write).error.code, status === 401 ? 'unauthorized' : 'forbidden')
      assert.equal(existsSync(documentPath(resolveConfig({ directory }))), false, 'отказ не пишет на диск')
    })
  }

  it('политика, которая падает на чтении запроса, закрывает маршрут', async () => {
    const mounted = mount(
      { directory: freshDir() },
      {
        connection: {
          requestRejection() {
            throw new Error('policy is broken')
          },
        },
      },
    )
    const response = await callState(mounted)
    assert.equal(response.captured.status, 403, 'fail closed, а не «пропустить»')
  })
})
