/**
 * @khanecho/dsh-plugin-podgroups — durable-документ состояния на диске.
 *
 * Зачем хосту файл, если панель и так рисовалась из `localStorage`: localStorage
 * принадлежит ИСТОЧНИКУ, а GUI открывают и с `127.0.0.1`, и с `localhost`, и с
 * tailnet-имени. Это три разных origin, то есть три разных localStorage — группы,
 * созданные в одном, в другом просто исчезают. Поэтому источник истины переезжает
 * на диск (`$DSH_HOME/plugin-data/podgroups/state.json`), а браузер оставляет
 * себе кеш.
 *
 * Документ — конверт вокруг НЕПРОЗРАЧНОГО для хоста состояния клиента:
 *
 *   { "version": 1, "rev": 3, "savedAt": 1762490000000, "state": { ... } }
 *
 *  - `version` — версия КОНВЕРТА, а не состояния. Несовпадение значит, что файл
 *    написан другой раскладкой плагина: толковать его поля наугад хуже, чем
 *    начать с пустого (байты при этом уходят в `.bak`, а не пропадают);
 *  - `rev` — монотонная ревизия. Клиент присылает ту, от которой считал правку;
 *    расхождение с диском — конфликт, и НИЧЕГО не пишется. Проверка всегда идёт
 *    по файлу: кеш в памяти не спасает от правки файла извне (человек открыл
 *    state.json редактором, второй процесс, восстановление из бэкапа);
 *  - `savedAt` — момент записи, чтобы UI мог честно сказать «сохранено тогда-то»;
 *  - `state` — состояние клиента как есть (или `null`, пока его не было). Хост
 *    его не разбирает и не нормализует: схема — забота браузерной половины, а
 *    хост обязан вернуть ровно то, что получил, иначе чужая правка «похудеет».
 *
 * Запись атомарная (временный файл рядом + `rename`): падение процесса не
 * оставляет половину JSON, а `rename` в том же каталоге — атомарная замена и на
 * POSIX, и на Windows. Права 0600 на файл и 0700 на каталог: в группах и заметках
 * к сессиям бывает личное.
 *
 * Ошибки чтения наружу не бросаются: битый JSON, чужой конверт или мусор вместо
 * объекта дают пустой документ, а старый файл уезжает в `state.json.bak` —
 * молча потерять байты хуже, чем показать пустой список.
 *
 * Импорты — только `node:*`: половина обязана грузиться и `link:`-установкой из
 * каталога workspace, где `node_modules` харнесса нет.
 */

import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve as resolvePath } from 'node:path'

/** Версия конверта. Меняется только вместе со схемой чтения ниже. */
export const DOC_VERSION = 1

/** Потолок сериализованного состояния по умолчанию: 4 МиБ. */
export const DEFAULT_MAX_BYTES = 4 * 1024 * 1024

/** Имя файла внутри каталога плагина. */
const STATE_FILE = 'state.json'

/** Суффикс отложенного файла: расширение сохраняем (`state.json.bak`). */
const BACKUP_SUFFIX = '.bak'

/** Права каталога: состояние принадлежит человеку, а не всей машине. */
const DIR_MODE = 0o700

/** Права файла: группы, избранное и заметки читает только владелец. */
const FILE_MODE = 0o600

/**
 * Сколько РАЗНЫХ проблем с документом попадёт в лог за жизнь плагина.
 *
 * Потолок нужен, потому что ключ дедупликации — текст: подменяемый файл мог бы
 * иначе копить записи бесконечно, а лог плагина читает человек, а не grep.
 */
const MAX_LOGGED_PROBLEMS = 8

/**
 * Ошибка бизнес-правила: код уходит в JSON, статус выбирает маршрут.
 *
 * Конфликт ревизий сюда НЕ входит: это не ошибка ввода, а штатный ответ
 * «перечитай и повтори», и он возвращается результатом записи.
 */
export class StoreError extends Error {
  /**
   * @param code - `bad-request` | `too-large` | `internal`.
   * @param message - текст для UI на русском.
   */
  constructor(code, message) {
    super(message)
    this.name = 'StoreError'
    this.code = code
  }
}

/**
 * `$DSH_HOME` (по умолчанию `~/.dsh`).
 * @param env - окружение процесса (подменяется в тестах).
 * @returns абсолютный путь.
 */
export function dshHome(env = process.env) {
  const fromEnv = env?.DSH_HOME
  const trimmed = typeof fromEnv === 'string' ? fromEnv.trim() : ''
  return trimmed === '' ? join(homedir(), '.dsh') : resolvePath(trimmed)
}

/**
 * Развернуть `~` и сделать путь абсолютным.
 * @param path - путь из конфига.
 * @returns абсолютный путь.
 */
function expandDirectory(path) {
  const trimmed = path.trim()
  if (trimmed === '~') return homedir()
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) return join(homedir(), trimmed.slice(2))
  return isAbsolute(trimmed) ? trimmed : resolvePath(trimmed)
}

/**
 * Свести сырой config композиции к рабочей спеке.
 *
 * Дефолты живут здесь, а не в `Config`: каталог по умолчанию зависит от
 * `DSH_HOME` процесса, а schema композиции — статическое описание, которому
 * окружение недоступно. Поэтому `Config` остаётся голой схемой, как у соседних
 * плагинов мастерской.
 *
 * @param config - сырой config (может быть undefined).
 * @param env - окружение процесса.
 * @returns `{ directory, maxBytes }`.
 */
export function resolveConfig(config, env = process.env) {
  const raw = config ?? {}
  const directory =
    typeof raw.directory === 'string' && raw.directory.trim() !== ''
      ? expandDirectory(raw.directory)
      : join(dshHome(env), 'plugin-data', 'podgroups')
  // Мусор в потолке (0, отрицательное, NaN) не должен отключать защиту:
  // «ноль байт» — это не «без потолка», а неработающее сохранение.
  const maxBytes =
    typeof raw.maxBytes === 'number' && Number.isFinite(raw.maxBytes) && raw.maxBytes > 0
      ? Math.floor(raw.maxBytes)
      : DEFAULT_MAX_BYTES
  return { directory, maxBytes }
}

/**
 * Абсолютный путь документа состояния.
 * @param spec - `{ directory }` из resolveConfig.
 * @returns путь файла.
 */
export function documentPath(spec) {
  return join(spec.directory, STATE_FILE)
}

/**
 * Свежий документ: ревизия 0, состояния ещё нет.
 * @returns `{ version, rev, savedAt, state }`.
 */
export function emptyDocument() {
  return { version: DOC_VERSION, rev: 0, savedAt: 0, state: null }
}

/**
 * Пришло ли значение из JSON как «объект».
 *
 * Проверки на прототип не нужны: и файл, и тело запроса приходят из JSON.parse,
 * где единственные ловушки — `null` и массив.
 *
 * @param value - проверяемое значение.
 * @returns true для обычного объекта.
 */
export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Правильный ли конверт на диске.
 *
 * Строгость важнее терпимости: документ с чужой ревизией или нечисловым
 * `savedAt` — это уже не наш файл, и продолжать его «дописывать» значит
 * унаследовать чужую ошибку. Состояние внутри не проверяется: его схема
 * принадлежит браузерной половине.
 *
 * @param value - разобранный JSON.
 * @returns true, если конверт наш и структурно целый.
 */
export function isValidDocument(value) {
  if (!isPlainObject(value)) return false
  if (value.version !== DOC_VERSION) return false
  if (!Number.isInteger(value.rev) || value.rev < 0) return false
  if (typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt) || value.savedAt < 0) return false
  if (value.state !== null && !isPlainObject(value.state)) return false
  return true
}

/**
 * Проверить базовую ревизию запроса.
 *
 * Отсутствующая ревизия — это не «первая запись»: клиент обязан знать, поверх
 * чего он пишет, иначе две вкладки молча затирали бы друг друга.
 *
 * @param rev - значение из тела запроса.
 * @returns та же ревизия.
 * @throws StoreError `bad-request`.
 */
export function assertRev(rev) {
  if (!Number.isInteger(rev) || rev < 0) {
    throw new StoreError('bad-request', 'поле rev должно быть целым числом не меньше нуля')
  }
  return rev
}

/**
 * Проверить состояние клиента на входе записи.
 *
 * Хост не проверяет содержимое, но требует версию схемы: состояние без `v: 1`
 * — это либо чужая версия плагина, либо повреждённый кеш, и записывать его
 * поверх рабочего документа нельзя.
 *
 * @param state - значение из тела запроса.
 * @returns то же состояние.
 * @throws StoreError `bad-request`.
 */
export function assertStateDocument(state) {
  if (!isPlainObject(state)) throw new StoreError('bad-request', 'поле state должно быть JSON-объектом')
  if (state.v !== 1) throw new StoreError('bad-request', 'состояние должно быть версии 1 (поле v)')
  return state
}

/**
 * Размер сериализованного состояния в байтах UTF-8.
 * @param state - состояние клиента.
 * @returns размер в байтах.
 * @throws StoreError `bad-request`, если сериализация невозможна.
 */
export function stateBytes(state) {
  let text
  try {
    text = JSON.stringify(state)
  } catch {
    // Циклическая ссылка не приезжает из JSON, но store — публичный модуль:
    // падать с TypeError на границе было бы ошибкой вызывающего.
    throw new StoreError('bad-request', 'состояние не сериализуется в JSON')
  }
  if (typeof text !== 'string') throw new StoreError('bad-request', 'состояние не сериализуется в JSON')
  return Buffer.byteLength(text, 'utf8')
}

/**
 * Проверить потолок состояния.
 *
 * Потолок считается по сериализованному состоянию, а не по файлу: обвязка
 * конверта — наша, её размер фиксирован, и человеку в сообщении об ошибке
 * важно «сколько весят мои группы», а не «сколько весит JSON вместе с rev».
 *
 * @param spec - `{ maxBytes }` из resolveConfig.
 * @param state - состояние клиента.
 * @returns размер в байтах.
 * @throws StoreError `too-large`.
 */
export function assertStateSize(spec, state) {
  const bytes = stateBytes(state)
  if (bytes > spec.maxBytes) {
    throw new StoreError('too-large', `состояние больше потолка (${bytes} > ${spec.maxBytes} Б)`)
  }
  return bytes
}

/**
 * Отложить испорченный файл в сторону.
 *
 * Best effort по трём причинам: rename поверх существующего `.bak` на Windows
 * не заменяет файл (POSIX — заменяет), каталог может быть только для чтения, а
 * неудача уборки не должна отменять чтение. Даже когда переименовать не вышло,
 * байты остаются в исходном файле — то есть не теряются.
 *
 * @param path - путь испорченного файла.
 * @returns true, если файл действительно переехал в `.bak`.
 */
function quarantine(path) {
  const backup = `${path}${BACKUP_SUFFIX}`
  try {
    renameSync(path, backup)
    return true
  } catch {
    try {
      unlinkSync(backup)
      renameSync(path, backup)
      return true
    } catch {
      return false
    }
  }
}

/**
 * Прочитать документ с диска.
 *
 * @param spec - `{ directory }` из resolveConfig.
 * @param onProblem - необязательный приёмник человеческого описания проблемы;
 *   вызывается не чаще одного раза за чтение и не может сорвать чтение.
 * @returns `{ doc, path }`; `doc` — пустой документ, если файла нет или он
 *   непригоден.
 */
export function readDocument(spec, onProblem) {
  const path = documentPath(spec)
  const report = (problem) => {
    if (typeof onProblem !== 'function') return
    try {
      onProblem(problem)
    } catch {
      // Логгер — не причина отдавать 500 вместо пустого состояния.
    }
  }

  let raw
  try {
    raw = readFileSync(path, 'utf8')
  } catch (error) {
    // ENOENT — штатное «состояние ещё не создавали». Прочие ошибки (EACCES,
    // EISDIR) тоже не повод ронять панель, но о них стоит сказать в лог.
    if (error?.code !== 'ENOENT') {
      report(`не удалось прочитать ${path}: ${error?.message ?? String(error)}`)
    }
    return { doc: emptyDocument(), path }
  }

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    const moved = quarantine(path)
    report(
      moved
        ? `${path} — битый JSON, файл отложен в ${path}${BACKUP_SUFFIX}`
        : `${path} — битый JSON, отложить в ${path}${BACKUP_SUFFIX} не удалось, файл оставлен на месте`,
    )
    return { doc: emptyDocument(), path }
  }

  if (!isValidDocument(parsed)) {
    const moved = quarantine(path)
    report(
      moved
        ? `${path} — не документ podgroups v${DOC_VERSION}, файл отложен в ${path}${BACKUP_SUFFIX}`
        : `${path} — не документ podgroups v${DOC_VERSION}, отложить в ${path}${BACKUP_SUFFIX} не удалось, файл оставлен на месте`,
    )
    return { doc: emptyDocument(), path }
  }

  // Отдаём ровно известные поля: лишние ключи чужого/будущего файла не должны
  // утекать в HTTP-ответ клиенту, который их не ждёт.
  return {
    doc: { version: DOC_VERSION, rev: parsed.rev, savedAt: parsed.savedAt, state: parsed.state },
    path,
  }
}

/**
 * Атомарно записать документ (tmp рядом + rename).
 *
 * `mkdirSync` внутри: первый запуск плагина не должен требовать, чтобы человек
 * заранее создал каталог. Права 0700 выставляются только СОЗДАННОМУ нами
 * каталогу: если `directory` задан конфигом и уже существует, у него могли быть
 * свои права и соседи по каталогу, а приватность содержимого всё равно держит
 * файл с 0600. `chmod` здесь — гигиена, а не условие записи: на нестандартной
 * ФС он может быть недоступен, и запись от этого не перестаёт быть записью.
 *
 * @param path - путь документа.
 * @param document - конверт целиком.
 * @throws ошибка файловой системы (её превращает в 500 маршрут).
 */
function writeAtomic(path, document) {
  const directory = dirname(path)
  // umask только сужает режим, поэтому свежесозданный каталог и так 0700; chmod
  // нужен файловым системам, которые режим из mkdir проигнорировали.
  const created = !existsSync(directory)
  mkdirSync(directory, { recursive: true, mode: DIR_MODE })
  if (created) {
    try {
      chmodSync(directory, DIR_MODE)
    } catch {
      // Права каталога — не условие: файл всё равно пишется с 0600.
    }
  }

  // Уникальность имени важна не только от параллельных процессов: тот же
  // процесс может писать снова через миллисекунду, а уникальность спасает от
  // «rename поверх своего же временного файла».
  const temporary = `${path}.${process.pid}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.tmp`
  try {
    writeFileSync(temporary, `${JSON.stringify(document)}\n`, { encoding: 'utf8', mode: FILE_MODE })
    renameSync(temporary, path)
    try {
      chmodSync(path, FILE_MODE)
    } catch {
      // На Windows mode у rename сохраняется от временного файла; chmod здесь
      // только для ФС, где writeFileSync mode проигнорировал.
    }
  } catch (error) {
    try {
      unlinkSync(temporary)
    } catch {
      // Временного файла могло не появиться — вторая ошибка не должна
      // маскировать первую (её и увидит маршрут).
    }
    throw error
  }
}

/**
 * Записать состояние поверх документа с ожидаемой ревизией.
 *
 * CAS по ФАЙЛУ, а не по кешу: перед проверкой документ перечитывается. Вызывать
 * конкурентно из одного процесса нельзя — сериализацию даёт `StateStore`.
 *
 * @param spec - `{ directory, maxBytes }` из resolveConfig.
 * @param baseRev - ревизия, поверх которой клиент строил правку.
 * @param state - состояние клиента (version 1).
 * @param options - `{ now, onProblem }`; `now` подменяется в тестах.
 * @returns `{ ok: true, doc }` или `{ ok: false, conflict: true, doc }`, где
 *   `doc` — актуальный документ на диске (его клиент и получит в 409).
 * @throws StoreError на негодном вводе, ошибку ФС — на сбое записи.
 */
export function writeDocument(spec, baseRev, state, options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()

  // Порядок важен: сначала ввод (400), затем потолок (413), и только потом
  // чтение и CAS — иначе на гигантское тело мы бы зря читали файл.
  assertRev(baseRev)
  assertStateDocument(state)
  assertStateSize(spec, state)

  const current = readDocument(spec, options.onProblem)
  if (current.doc.rev !== baseRev) {
    return { ok: false, conflict: true, doc: current.doc }
  }

  const next = { version: DOC_VERSION, rev: current.doc.rev + 1, savedAt: now(), state }
  writeAtomic(current.path, next)
  return { ok: true, doc: next }
}

/**
 * Один сериализованный владелец файла.
 *
 * Два быстрых клика в UI (или две вкладки на одном origin) не должны
 * перемешать записи: пока предыдущая не закончилась, следующая ждёт. Хвост
 * ошибок не копит — иначе одна неудачная попытка (413, EACCES) навсегда
 * заблокировала бы сохранение.
 *
 * Документ в памяти НЕ кешируется осознанно: правка файла извне должна
 * ломать следующий CAS, а не затираться кешем.
 */
export class StateStore {
  /**
   * @param spec - `{ directory, maxBytes }` из resolveConfig.
   * @param options - `{ logger, now }`.
   */
  constructor(spec, options = {}) {
    this.spec = spec
    this.logger = options.logger
    this.now = typeof options.now === 'function' ? options.now : () => Date.now()
    this.tail = Promise.resolve()
    this.seenProblems = new Set()

    // Один пробный читай на старте: про битый файл человек должен узнать из
    // лога загрузки плагина, а не из тихого пустого списка групп при первом
    // открытии панели. Дальше дедупликация держит лог тихим на каждый запрос.
    this.read()
  }

  /**
   * Прочитать актуальный документ с диска.
   * @returns конверт `{ version, rev, savedAt, state }`.
   */
  read() {
    const { doc } = readDocument(this.spec, (problem) => this.warn(problem))
    return doc
  }

  /**
   * Записать состояние, если ревизия на диске всё ещё равна `baseRev`.
   * @param baseRev - ожидаемая ревизия.
   * @param state - состояние клиента.
   * @returns промис с результатом `writeDocument`.
   */
  commit(baseRev, state) {
    const run = this.tail.then(() =>
      writeDocument(this.spec, baseRev, state, {
        now: this.now,
        onProblem: (problem) => this.warn(problem),
      }),
    )
    this.tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  /**
   * Записать предупреждение, не повторяя один и тот же текст.
   *
   * Ключ — сам текст: одно и то же повреждение не должно попадать в лог на
   * каждый GET панели, но РАЗНЫЕ проблемы обязаны быть видны обе (например,
   * сначала сбой чтения, потом испорченный документ). Так же ведёт себя случай
   * только для чтения ФС, где отложить файл в `.bak` не удалось и проблема
   * повторяется буквально.
   *
   * @param problem - человеческое описание проблемы.
   */
  warn(problem) {
    const key = String(problem)
    if (this.seenProblems.has(key)) return
    if (this.seenProblems.size >= MAX_LOGGED_PROBLEMS) return
    this.seenProblems.add(key)
    try {
      this.logger?.warn?.('[podgroups] %s', key)
    } catch {
      // Чужой логгер не должен ронять чтение состояния.
    }
  }
}
