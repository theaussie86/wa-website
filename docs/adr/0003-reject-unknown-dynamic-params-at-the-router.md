# Reject unknown dynamic params at the router, not with notFound() in the page body

Routes whose parameter list is complete at build time set `export const dynamicParams = false`
next to their `generateStaticParams` (`src/app/blog/[slug]`,
`src/app/second-brain-anleitung/guide/[chapter]`). Unknown parameters are then rejected by the
router and answered from `src/app/not-found.tsx`, rendered inside the root layout. The reason is a
rendering detail that is easy to mistake for a status-code bug: when `notFound()` is thrown from a
page body, Next renders the not-found boundary into its internal error document
(`<html id="__next_error__">`), which bypasses the root layout. The response carries HTTP 404 and
`<meta name="robots" content="noindex">`, but the server-rendered `<body>` holds 38 characters -
the page only appears after hydration, and never without JavaScript.

Issue #28 reported HTTP 200 for missing blog slugs. That symptom had a different cause and was
already gone: `CookieConsentProvider` returned `null` until a `useEffect` had run, so on the server
it discarded the whole page tree including the page that calls `notFound()`. Nothing threw
server-side, the response was 200, and the 404 happened in the browser. Commit 0dca7fb (issue #34)
fixed that. `src/proxy.ts` was never involved - its matcher only covers
`/second-brain-anleitung/guide/:path*`.

Rewriting missing slugs in `src/proxy.ts`, which the Next documentation suggests for exactly this
case, was rejected: it would need the post list inside the proxy and turn `_posts/` into a second
source of truth, and it buys nothing here because that directory ships inside the image - a new
article means a new build either way, which is also what makes `dynamicParams = false` safe.
`experimental.globalNotFound` was rejected because it bypasses the root layout by design, so fonts,
global styles, header and footer would have to be duplicated in that file, and it only covers
unmatched URLs, not `notFound()`.

What this does not fix: a `notFound()` call that still has to happen inside a page body - because
the resource can only be checked at request time - keeps producing the empty error shell. No route
does that today, and any future one should be weighed against pinning its parameter list instead.
The gated guide is a partial exception: an unknown chapter answers 307 from `src/proxy.ts` before
the router ever sees it, and only reaches the 404 path once a valid token is present.

Known side effect: every request rejected by `dynamicParams = false` writes two lines to stderr,
`Error: Internal: NoFallbackError` and `at ignore-listed frames` (issue #60). Unmatched URLs do not.
Status and markup are unaffected. `NoFallbackError` is Next's internal signal for "no page for this
param"; the main request path catches it (`server/base-server.js`, `server/lib/router-server.js`)
and serves the not-found route. The log line comes from a second path (as of Next 16.3):
`build/templates/app-page-runtime.js` throws the error from the response generator,
`server/response-cache/index.js` hands that same promise to the server's internal `waitUntil` as
well as to the caller, and `createInternalWaitUntil()` in `server/next-server.js` builds that
`waitUntil` with `onError: console.error` (`server/after/awaiter.js`), which does not filter
`NoFallbackError`. Upstream: https://github.com/vercel/next.js/issues/90537, unchanged through
Next 16.5.0. The line is left in deliberately. Switching to `dynamicParams = true` or a slug guard
in `src/proxy.ts` is ruled out above. Piping the server through a stderr filter in the container
would stop Node from being PID 1, so Dokploy's `SIGTERM` and the exit code no longer arrive cleanly,
and a content filter can swallow real errors. Wrapping `console.error` in `instrumentation.ts` or
patching `node_modules` means patching Next's behaviour and breaks silently on upgrades. Recheck on
every Next upgrade: start `node .next/standalone/server.js`, request an unknown `/blog/<slug>`, and
delete this paragraph once the line is gone.

`npm run check:404` guards both failure modes - a 200 on a dead URL and a 404 with an empty body -
and runs in CI against the built application. It covers router-rejected paths only; there is no
route left whose 404 depends on `notFound()`.
