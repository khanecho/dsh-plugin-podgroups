/**
 * Route guard: an HTTP route answers only an authenticated DSH browser.
 *
 * The harness keeps its own admission policy on the `connection` service.
 * `requestRejection(request)` applies the trusted Host/Origin fence and then
 * the signed browser cookie check, returning 401/403 or `undefined`; core HTTP
 * surfaces (`/`, `/api`) run exactly that policy. A route registered straight
 * on `webServer` is otherwise reachable without it: `GET /` answers 401 while
 * a plugin route answers 200 to the same client.
 *
 * The service is looked up lazily, once per request, for two reasons:
 * `connection` may activate after this plugin, and a unit test mounts the
 * plugin without a web stack — there the guard stays inert, because there is
 * nothing to authenticate against.
 *
 * The guard is deliberately local to each package: plugins stay self-contained
 * (a `link:` install must not need a sibling workspace package).
 */

/**
 * Wrap one `webServer` route so its handler runs behind the host admission
 * policy.
 *
 * @param server - the `webServer` service (anything with `register`).
 * @param owner - a context whose `get('connection')` resolves the service.
 * @returns `{ register(route) }` with the same contract as the service.
 */
export function guardedServer(server, owner) {
  return {
    register(route) {
      return server.register({ ...route, handler: withGuard(owner, route.handler) })
    },
  }
}

/**
 * Wrap a bare handler with the admission policy.
 *
 * @param owner - a context whose `get('connection')` resolves the service.
 * @param handler - the original `(request, response)` handler.
 * @returns the guarded handler.
 */
export function withGuard(owner, handler) {
  return function guarded(request, response) {
    const connection = serviceOf(owner)
    if (connection !== undefined) {
      let rejection
      try {
        rejection = typeof connection.requestRejection === 'function'
          ? connection.requestRejection(request)
          : undefined
      } catch {
        // A policy that cannot read the request rejects it: fail closed.
        rejection = 403
      }
      if (rejection !== undefined) {
        deny(response, rejection)
        return undefined
      }
    }
    return handler(request, response)
  }
}

/**
 * Read the connection service without letting a half-built context throw.
 *
 * @param owner - plugin or web context.
 * @returns the service, or `undefined` when the deployment has no auth layer.
 */
function serviceOf(owner) {
  try {
    const connection = owner.get('connection')
    return connection === null ? undefined : connection
  } catch {
    return undefined
  }
}

/**
 * Answer a rejected request. The body mirrors the shape every plugin route
 * already uses, so a client can tell a refusal from a route error.
 *
 * @param response - server response.
 * @param status - 401 or 403 as decided by the host policy.
 */
function deny(response, status) {
  if (response.headersSent === true || response.writableEnded === true) return
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify({
    ok: false,
    error: status === 401
      ? { code: 'unauthorized', message: 'an authenticated DSH browser session is required' }
      : { code: 'forbidden', message: 'the host admission fence rejected this request' },
  }))
}
