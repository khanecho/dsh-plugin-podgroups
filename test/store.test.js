/**
 * Хранилище состояния: конверт, атомарная запись, CAS по ревизии, потолок и
 * терпимое чтение. Никакого DSH здесь не запущено — только файловая система,
 * поэтому тест проверяет ровно те обещания, на которые опирается маршрут.
 *
 * Фейковый логгер вместо ctx.logger: важно не «как логируется», а «сколько раз»
 * — битый файл должен дать ОДНУ запись за жизнь плагина, а не по одной на
 * каждый GET панели.
 */

import assert from 'node:assert/strict'
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'

import {
  DEFAULT_MAX_BYTES,
  DOC_VERSION,
  StateStore,
  StoreError,
  documentPath,
  emptyDocument,
  resolveConfig,
  readDocument,
  writeDocument,
} from '../lib/store.js'

/** Каталоги, которые надо убрать после теста. */
const scratch = []

afterEach(() => {
  while (scratch.length > 0) rmSync(scratch.pop(), { recursive: true, force: true })
})

/** Свежий временный каталог. */
function freshDir() {
  const directory = mkdtempSync(join(tmpdir(), 'podgroups-store-'))
  scratch.push(directory)
  return directory
}

/** Спека поверх временного каталога. */
function specOf(directory, extra = {}) {
  return resolveConfig({ directory, ...extra })
}

/**
 * Правдоподобное состояние клиента: ровно те поля, что пишет браузерная
 * половина (v/workspaces/settings/seen/sorts).
 * @param marker - метка, чтобы различать две правки в тестах.
 */
function clientState(marker = 'A') {
  return {
    v: 1,
    workspaces: {
      ws_1: {
        groups: [{ id: 'pg_1', name: `Группа ${marker}`, color: '#ff8800', children: [] }],
        assignments: { ses_1: 'pg_1' },
        favorites: [],
        pinned: {},
        notes: { ses_1: 'заметка к сессии' },
      },
    },
    settings: { sidebarOpacity: 0.9 },
    seen: { ses_1: 1762490000000 },
    sorts: { ws_1: 'updated' },
  }
}

/** Временные файлы записи (их не должно оставаться). */
function tempFiles(directory) {
  try {
    return readdirSync(directory).filter((entry) => entry.endsWith('.tmp'))
  } catch {
    return []
  }
}

/** Размер файла в байтах (нет файла — null). */
function bytesOf(path) {
  return existsSync(path) ? readFileSync(path) : null
}

describe('чтение: пустой, битый и чужой документ', () => {
  it('отсутствие файла — пустой документ, а не ошибка', () => {
    const directory = freshDir()
    const spec = specOf(directory)
    const { doc, path } = readDocument(spec)
    assert.deepEqual(doc, emptyDocument())
    assert.equal(doc.version, DOC_VERSION)
    assert.equal(doc.rev, 0)
    assert.equal(doc.savedAt, 0)
    assert.equal(doc.state, null)
    assert.equal(path, documentPath(spec))
    assert.deepEqual(readdirSync(directory), [])
  })

  it('битый JSON уезжает в state.json.bak, а чтение отдаёт пустой документ', () => {
    const directory = freshDir()
    const spec = specOf(directory)
    const path = documentPath(spec)
    const broken = '{"version": 1, "rev": 3, "state": {"v": 1}' // нет закрывающей скобки
    writeFileSync(path, broken, 'utf8')

    const problems = []
    const first = readDocument(spec, (problem) => problems.push(problem))
    assert.deepEqual(first.doc, emptyDocument())
    assert.equal(problems.length, 1, 'о проблеме сообщают один раз за чтение')
    assert.equal(existsSync(path), false, 'испорченный файл не остаётся под рабочим именем')
    assert.equal(readFileSync(`${path}.bak`, 'utf8'), broken, 'байты сохранены целиком')

    // Повторное чтение — уже пустой каталог: это не ошибка и не второй warning.
    const second = readDocument(spec, (problem) => problems.push(problem))
    assert.deepEqual(second.doc, emptyDocument())
    assert.equal(problems.length, 1)
  })

  it('чужой version и структурно негодный конверт — тоже .bak и пустой документ', () => {
    const directory = freshDir()
    const spec = specOf(directory)
    const path = documentPath(spec)

    const foreign = `${JSON.stringify({ version: 2, rev: 7, savedAt: 5, state: { v: 1 } })}\n`
    writeFileSync(path, foreign, 'utf8')
    assert.deepEqual(readDocument(spec).doc, emptyDocument())
    assert.equal(readFileSync(`${path}.bak`, 'utf8'), foreign)

    // Тот же конверт, но с нечисловой ревизией: «почти наш» файл тоже не
    // дописывается наугад.
    const malformed = `${JSON.stringify({ version: 1, rev: '3', savedAt: 5, state: { v: 1 } })}\n`
    writeFileSync(path, malformed, 'utf8')
    assert.deepEqual(readDocument(spec).doc, emptyDocument())
    assert.equal(readFileSync(`${path}.bak`, 'utf8'), malformed)
  })

  it('state не объектом в файле — конверт негоден', () => {
    const directory = freshDir()
    const spec = specOf(directory)
    const path = documentPath(spec)
    writeFileSync(path, JSON.stringify({ version: 1, rev: 1, savedAt: 1, state: [1, 2] }), 'utf8')
    assert.deepEqual(readDocument(spec).doc, emptyDocument())
    assert.equal(existsSync(path), false)
  })
})

describe('запись: атомарность, ревизии и права', () => {
  it('запись и чтение возвращают один документ, rev растёт, savedAt ставится', () => {
    const directory = freshDir()
    const spec = specOf(directory)
    const state = clientState()

    const written = writeDocument(spec, 0, state, { now: () => 1762490000123 })
    assert.equal(written.ok, true)
    assert.equal(written.doc.rev, 1)
    assert.equal(written.doc.savedAt, 1762490000123)
    assert.equal(written.doc.version, DOC_VERSION)
    assert.deepEqual(written.doc.state, state)

    const read = readDocument(spec)
    assert.deepEqual(read.doc, written.doc)
    // Временных файлов не осталось: в каталоге ровно документ.
    assert.deepEqual(readdirSync(directory), ['state.json'])
    assert.equal(tempFiles(directory).length, 0)

    const path = documentPath(spec)
    if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o600)
  })

  it('два последовательных коммита дают rev 1 и rev 2', () => {
    const directory = freshDir()
    const spec = specOf(directory)
    let clock = 1000
    const now = () => (clock += 10)

    const first = writeDocument(spec, 0, clientState('A'), { now })
    const second = writeDocument(spec, first.doc.rev, clientState('B'), { now })
    assert.equal(first.doc.rev, 1)
    assert.equal(second.doc.rev, 2)
    assert.ok(second.doc.savedAt > first.doc.savedAt, 'savedAt второго коммита позже')
    assert.equal(readDocument(spec).doc.rev, 2)
    assert.ok(JSON.stringify(readDocument(spec).doc.state).includes('Группа B'))
    assert.equal(tempFiles(directory).length, 0)
  })

  it('устаревшая база — конфликт, байты файла не меняются', () => {
    const directory = freshDir()
    const spec = specOf(directory)
    const path = documentPath(spec)

    const first = writeDocument(spec, 0, clientState('A'), { now: () => 111 })
    const before = bytesOf(path)

    const stale = writeDocument(spec, 0, clientState('B'), { now: () => 222 })
    assert.equal(stale.ok, false)
    assert.equal(stale.conflict, true)
    assert.equal(stale.doc.rev, first.doc.rev, '409 несёт актуальную ревизию')
    assert.deepEqual(stale.doc.state, clientState('A'), '409 несёт актуальное состояние')

    assert.deepEqual(bytesOf(path), before, 'конфликт ничего не пишет')
    assert.equal(tempFiles(directory).length, 0)
  })

  it('каталог создаётся рекурсивно, права 0700/0600', () => {
    const root = freshDir()
    const directory = join(root, 'nested', 'deeper', 'podgroups')
    const spec = specOf(directory)

    writeDocument(spec, 0, clientState(), { now: () => 1 })
    assert.equal(statSync(directory).isDirectory(), true)
    assert.equal(existsSync(documentPath(spec)), true)
    if (process.platform !== 'win32') {
      assert.equal(statSync(directory).mode & 0o777, 0o700)
      assert.equal(statSync(documentPath(spec)).mode & 0o777, 0o600)
    }
  })

  it('права существующего каталога из конфига не сужаются, файл всё равно 0600', () => {
    if (process.platform === 'win32') return
    const directory = freshDir()
    // Каталог мог достаться человеку от другого инструмента: менять его права
    // плагин не вправе, приватность держит сам файл.
    chmodSync(directory, 0o755)
    const spec = specOf(directory)
    writeDocument(spec, 0, clientState(), { now: () => 1 })
    assert.equal(statSync(directory).mode & 0o777, 0o755)
    assert.equal(statSync(documentPath(spec)).mode & 0o777, 0o600)
  })

  it('состояние сверх потолка и негодное состояние отвергаются без записи', () => {
    const directory = freshDir()
    const spec = specOf(directory, { maxBytes: 64 })
    const path = documentPath(spec)

    // Потолок 64 Б: базовое состояние обязано быть крошечным, иначе отвергли
    // бы саму подготовку теста, а не проверяемую запись.
    const ok = writeDocument(spec, 0, { v: 1, workspaces: {} }, { now: () => 1 })
    const before = bytesOf(path)

    const big = { v: 1, padding: 'x'.repeat(200) }
    assert.throws(() => writeDocument(spec, ok.doc.rev, big), (error) => {
      assert.equal(error instanceof StoreError, true)
      assert.equal(error.code, 'too-large')
      return true
    })
    assert.deepEqual(bytesOf(path), before, 'отказ по размеру не трогает файл')
    assert.equal(tempFiles(directory).length, 0)

    for (const badState of [null, [], { v: 2 }, 'state', 42]) {
      assert.throws(() => writeDocument(spec, ok.doc.rev, badState), (error) => {
        assert.equal(error.code, 'bad-request')
        return true
      })
    }
    // rev — только целое неотрицательное число; отсутствие rev не «первая запись».
    for (const badRev of [undefined, -1, 1.5, '0', null]) {
      assert.throws(() => writeDocument(spec, badRev, clientState('C')), (error) => {
        assert.equal(error.code, 'bad-request')
        return true
      })
    }
    assert.deepEqual(bytesOf(path), before)
  })
})

describe('StateStore: сериализация и перечитывание файла', () => {
  it('из двух одновременных коммитов выигрывает ровно один', async () => {
    const directory = freshDir()
    const spec = specOf(directory)
    const store = new StateStore(spec)

    const [first, second] = await Promise.all([
      store.commit(0, clientState('A')),
      store.commit(0, clientState('B')),
    ])
    assert.equal(first.ok, true)
    assert.equal(second.ok, false)
    assert.equal(second.conflict, true)
    assert.equal(second.doc.rev, 1)
    assert.equal(store.read().rev, 1)
    assert.deepEqual(store.read().state, clientState('A'))
    assert.equal(tempFiles(directory).length, 0)
  })

  it('правку файла извне видно: CAS идёт по диску, а не по памяти', async () => {
    const directory = freshDir()
    const spec = specOf(directory)
    const path = documentPath(spec)
    const store = new StateStore(spec)

    const first = await store.commit(0, clientState('A'))
    assert.equal(first.ok, true)

    // Кто-то (восстановление из бэкапа, второй процесс) переписал файл.
    writeFileSync(
      path,
      `${JSON.stringify({ version: DOC_VERSION, rev: 5, savedAt: 999, state: clientState('X') })}\n`,
      'utf8',
    )
    assert.equal(store.read().rev, 5)
    const stale = await store.commit(first.doc.rev, clientState('B'))
    assert.equal(stale.ok, false)
    assert.equal(stale.doc.rev, 5, 'конфликт считан с диска')
    assert.deepEqual(stale.doc.state, clientState('X'))
  })

  it('после неудачной записи следующая проходит (хвост не копит ошибки)', async () => {
    const directory = freshDir()
    const spec = specOf(directory, { maxBytes: 64 })
    const store = new StateStore(spec)

    await assert.rejects(
      () => store.commit(0, { v: 1, padding: 'x'.repeat(200) }),
      (error) => error.code === 'too-large',
    )
    const ok = await store.commit(0, { v: 1, workspaces: {} })
    assert.equal(ok.ok, true)
    assert.equal(ok.doc.rev, 1)
  })

  it('про битый файл предупреждают один раз, а не на каждый запрос', () => {
    const directory = freshDir()
    const spec = specOf(directory)
    writeFileSync(documentPath(spec), 'не json вовсе', 'utf8')

    const warnings = []
    const store = new StateStore(spec, { logger: { warn: (...args) => warnings.push(args) } })
    store.read()
    store.read()
    store.read()
    assert.equal(warnings.length, 1)
    assert.match(String(warnings[0][1] ?? warnings[0][0]), /битый JSON/)
  })
})

describe('журнал проблем', () => {
  it('один и тот же текст не повторяется, а разные проблемы видны обе', () => {
    const warnings = []
    const store = new StateStore(specOf(freshDir()), {
      logger: { warn: (...args) => warnings.push(args) },
    })

    store.warn('одна и та же беда')
    store.warn('одна и та же беда')
    assert.equal(warnings.length, 1, 'повтор того же текста в лог не идёт')
    store.warn('другая беда')
    assert.equal(warnings.length, 2, 'разные проблемы не глушат друг друга')
    assert.match(String(warnings[1][1]), /другая беда/)
  })
})

describe('конфиг', () => {
  it('по умолчанию лежит под $DSH_HOME/plugin-data/podgroups', () => {
    const home = freshDir()
    const spec = resolveConfig({}, { DSH_HOME: home })
    assert.equal(spec.directory, join(home, 'plugin-data', 'podgroups'))
    assert.equal(spec.maxBytes, DEFAULT_MAX_BYTES)
    assert.equal(DEFAULT_MAX_BYTES, 4 * 1024 * 1024)
  })

  it('пустой DSH_HOME — это ~/.dsh, а не каталог процесса', () => {
    const spec = resolveConfig({}, { DSH_HOME: '   ' })
    assert.equal(spec.directory, join(homedir(), '.dsh', 'plugin-data', 'podgroups'))
  })

  it('разворачивает ~, относительный путь и уважает потолок', () => {
    const tilde = resolveConfig({ directory: '~/podgroups-test' })
    assert.equal(tilde.directory, join(homedir(), 'podgroups-test'))

    const relative = resolveConfig({ directory: './tmp-podgroups' })
    assert.equal(relative.directory.startsWith('/'), true, 'относительный путь становится абсолютным')

    assert.equal(resolveConfig({ maxBytes: 4096 }).maxBytes, 4096)
    // Мусор в потолке не превращается в «без потолка».
    assert.equal(resolveConfig({ maxBytes: -5 }).maxBytes, DEFAULT_MAX_BYTES)
    assert.equal(resolveConfig({ maxBytes: Number.NaN }).maxBytes, DEFAULT_MAX_BYTES)
    assert.equal(resolveConfig({ maxBytes: 12.7 }).maxBytes, 12)
  })

  it('каталог из конфига главнее DSH_HOME', () => {
    const own = freshDir()
    const home = freshDir()
    const spec = resolveConfig({ directory: own }, { DSH_HOME: home })
    assert.equal(spec.directory, own)
  })
})

describe('границы', () => {
  it('writeDocument не пишет, если каталог недоступен (ошибка уходит наверх)', () => {
    // Каталогом делаем ФАЙЛ: mkdirSync(recursive) поверх него обязан упасть,
    // и это единственная причина получить исключение с диска.
    const root = freshDir()
    const notADirectory = join(root, 'nope')
    writeFileSync(notADirectory, 'x', 'utf8')
    assert.throws(() => writeDocument(specOf(notADirectory), 0, clientState(), { now: () => 1 }))
    assert.equal(existsSync(documentPath(specOf(notADirectory))), false)
  })
})
