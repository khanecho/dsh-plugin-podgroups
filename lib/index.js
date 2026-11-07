/**
 * @khanecho/dsh-plugin-podgroups — host-половина.
 *
 * Человек терял группы при открытии GUI с другого адреса: `127.0.0.1`,
 * `localhost` и tailnet-имя — три разных origin, а `localStorage` у каждого
 * свой. Поэтому теперь долговечный документ состояния принадлежит хосту
 * (`$DSH_HOME/plugin-data/podgroups/state.json`, см. ./store.js), браузер
 * держит кеш, а договор между половинами — два маршрута:
 *
 *  - `GET  /podgroups/state` — прочитать документ. Отвечает и тогда, когда
 *    файла ещё нет: `exists: false, state: null` — клиенту нужен честный ноль,
 *    чтобы отличить «пусто» от «сеть не ответила»;
 *  - `POST /podgroups/save`  — записать `{ rev, state }` поверх известной
 *    ревизии. `rev` — это CAS: клиент присылает ту ревизию, от которой считал
 *    правку, и при расхождении получает 409 С АКТУАЛЬНЫМИ `rev` и `state`.
 *    Ответ обязан нести состояние целиком, иначе клиент не сможет слить чужую
 *    правку со своей и повторить запись — а без слияния две вкладки затирали
 *    бы друг друга молча.
 *
 * Маршруты регистрируются через `guardedServer`: голый `webServer` не
 * применяет политику допуска ядра, и плагинный маршрут отвечал бы 200 тому,
 * кому `/` отвечает 401 (см. ./route-guard.js).
 *
 * `inject` пуст намеренно: половина не ждёт сервисов и не может задержать
 * браузерную часть. `webServer` берётся через `ctx.inject`, потому что в момент
 * `apply` его может ещё не быть в композиции.
 *
 * Импорты — только `node:*` и @deepseek-ai/schemastery: плагин, поставленный
 * `link:`-ом из каталога workspace, разрешает импорты от родительских
 * каталогов, где `node_modules` харнесса отсутствует.
 */

import z from '@deepseek-ai/schemastery'
import { guardedServer } from './route-guard.js'
import { StateStore, StoreError, resolveConfig } from './store.js'

/** Имя плагина в диагностике загрузчика. */
export const name = 'podgroups'

/** Жёстких зависимостей нет: `webServer` берётся через ctx.inject. */
export const inject = []

/**
 * Схема композиции; незаданное поле означает значение по умолчанию.
 *
 * Дефолты вычисляет `resolveConfig` из ./store.js: каталог по умолчанию
 * зависит от `DSH_HOME` процесса, а schema — статическое описание без доступа
 * к окружению.
 */
export const Config = z.object({
  /** Каталог документа; пусто — `$DSH_HOME/plugin-data/podgroups`. */
  directory: z.string(),
  /** Потолок сериализованного состояния в байтах. */
  maxBytes: z.number(),
})

/**
 * Запас тела запроса сверх потолка состояния: ключи, `rev` и JSON-обвязка.
 *
 * Читаем тело с жёстким потолком `maxBytes + overhead`, чтобы гигантский POST
 * не буферизовался целиком: отказ должен стоить памяти O(overhead), а не
 * O(тела).
 */
const BODY_OVERHEAD = 64 * 1024

/**
 * JSON-ответ без кеша.
 * @param response - ответ node:http.
 * @param status - HTTP-статус.
 * @param payload - тело.
 */
function sendJson(response, status, payload) {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(payload))
}

/**
 * Прочитать тело с потолком.
 * @param request - запрос node:http.
 * @param limit - потолок в байтах.
 * @returns Buffer.
 */
function readBody(request, limit) {
  return new Promise((resolvePromise, reject) => {
    const chunks = []
    let size = 0
    let done = false
    request.on('data', (chunk) => {
      if (done) return
      size += chunk.length
      if (size > limit) {
        done = true
        reject(new StoreError('too-large', `тело запроса больше ${limit} Б`))
        // Обрываем соединение сразу: дочитывать тело, которое мы всё равно
        // отвергнем, значит держать в памяти ровно то, от чего защищает потолок.
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      if (!done) resolvePromise(Buffer.concat(chunks))
    })
    request.on('error', (error) => {
      if (!done) {
        done = true
        reject(error)
      }
    })
  })
}

/**
 * Разобрать JSON-тело запроса.
 * @param request - запрос.
 * @param limit - потолок тела.
 * @returns объект тела.
 * @throws StoreError `bad-request`.
 */
async function readJsonBody(request, limit) {
  const raw = await readBody(request, limit)
  const text = raw.toString('utf8').trim()
  // Пустое тело — это не «сохраню чего-нибудь»: без `rev` и `state` запрос
  // невалиден, и пусть об этом скажет проверка полей, а не молчаливая запись.
  if (text === '') throw new StoreError('bad-request', 'тело запроса пустое')
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new StoreError('bad-request', 'тело запроса не является JSON')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new StoreError('bad-request', 'тело запроса должно быть JSON-объектом')
  }
  return parsed
}

/**
 * Ответ на ошибку с осмысленным статусом.
 * @param response - ответ.
 * @param logger - логгер плагина.
 * @param error - ошибка.
 */
function sendFailure(response, logger, error) {
  if (error instanceof StoreError) {
    const status = error.code === 'too-large' ? 413 : error.code === 'bad-request' ? 400 : 500
    if (status === 500) logger?.warn?.('[podgroups] сохранение состояния не удалось: %o', error)
    sendJson(response, status, { ok: false, error: { code: error.code, message: error.message } })
    return
  }
  logger?.warn?.('[podgroups] маршрут состояния упал: %o', error)
  sendJson(response, 500, {
    ok: false,
    error: { code: 'internal', message: error instanceof Error ? error.message : String(error) },
  })
}

/**
 * 405 с перечнем допустимых методов: клиент должен узнать, что чинить, из
 * заголовка, а не из текста.
 * @param response - ответ.
 * @param allowed - метод.
 */
function methodNotAllowed(response, allowed) {
  response.writeHead(405, { allow: allowed, 'content-type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify({ ok: false, error: { code: 'method', message: `только ${allowed}` } }))
}

/**
 * Точка сборки композиции.
 *
 * @param ctx - host-контекст плагина.
 * @param config - сырой config записи.
 */
export function apply(ctx, config) {
  const spec = resolveConfig(config)
  const store = new StateStore(spec, { logger: ctx?.logger })

  ctx.inject(['webServer'], (webCtx) => {
    // Логгер дочернего контекста точнее: маршруты принадлежат области
    // `webServer`, и её сообщения не должны искаться у родителя.
    const logger = webCtx.logger ?? ctx?.logger
    const server = () => guardedServer(webCtx.webServer, webCtx)

    webCtx.effect(
      () =>
        server().register({
          kind: 'exact',
          path: '/podgroups/state',
          handler: (request, response) => {
            if (request.method !== 'GET') return methodNotAllowed(response, 'GET')
            try {
              const doc = store.read()
              sendJson(response, 200, {
                ok: true,
                // `exists` — про СОДЕРЖИМОЕ, а не про файл: документ с
                // `state: null` означает «состояния ещё не сохраняли».
                exists: doc.state !== null,
                rev: doc.rev,
                savedAt: doc.savedAt,
                state: doc.state,
              })
            } catch (error) {
              sendFailure(response, logger, error)
            }
          },
        }),
      'podgroups: state route',
    )

    webCtx.effect(
      () =>
        server().register({
          kind: 'exact',
          path: '/podgroups/save',
          handler: async (request, response) => {
            if (request.method !== 'POST') return methodNotAllowed(response, 'POST')
            try {
              const body = await readJsonBody(request, spec.maxBytes + BODY_OVERHEAD)
              // Валидацию `rev`/`state` делает store: один источник правил на
              // маршрут и на прямые вызовы store из тестов.
              const result = await store.commit(body.rev, body.state)
              if (!result.ok) {
                sendJson(response, 409, {
                  ok: false,
                  error: {
                    code: 'conflict',
                    message: 'состояние на хосте изменилось: перечитайте rev, слейте правки и повторите',
                  },
                  rev: result.doc.rev,
                  savedAt: result.doc.savedAt,
                  state: result.doc.state,
                })
                return
              }
              sendJson(response, 200, { ok: true, rev: result.doc.rev, savedAt: result.doc.savedAt })
            } catch (error) {
              sendFailure(response, logger, error)
            }
          },
        }),
      'podgroups: save route',
    )
  })
}

export default { name, inject, Config, apply }
