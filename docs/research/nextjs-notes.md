Date checked: 2026-12-19. Source: the docs bundled with next@16.5.3 in node_modules/next/dist/docs.

# Next.js 16.5.3 App Router notes for this app

The app is an internal, fully dynamic dashboard: every page reads Postgres at request time and nothing should be cached. Doc paths below are relative to `node_modules/next/dist/docs/`. Points marked "inference" are not doc text.

## Recommendation

Turn Cache Components off. Remove `cacheComponents` **and** `partialPrefetching` from `next.config.ts`, and put `export const dynamic = 'force-dynamic'` in `app/layout.tsx`. For a dashboard where nothing is cacheable this means no Suspense requirements, no build-time prerender checks, and `Date.now()` works anywhere. Keeping it on also works, at the cost of a `loading.tsx` or `<Suspense>` on every route and `await connection()` before database reads.

## 1. Reading the database with `cacheComponents: true`

- Any async I/O counts as uncached data unless cached: a DB query, `fetch`, `await params`, `cookies()`, `headers()`, `connection()`. It must sit inside `<Suspense>` or a `loading.tsx`, or you get "Uncached data was accessed outside of `<Suspense>`" (`messages/blocking-route.md`). Find the culprit with `next build --debug-prerender`.
- Fixes listed in `messages/blocking-prerender-dynamic.md`: wrap in `<Suspense>`; add `loading.tsx`; `"use cache"` (wrong here, it caches); `export const instant = false` (only turns off instant-navigation checking; "Don't use this to dismiss the error").
- `connection()` from `next/server` (`api-reference/functions/connection.md`): only needed when nothing else marks the work as per-request. Async DB queries already stop the prerender (`api-reference/functions/io.md`). Inference: calling `await connection()` at the top of data-access functions makes it explicit that no query starts during `next build`.
- `Date.now()`, `new Date()`, `Math.random()`, `crypto.randomUUID()` during render cause separate prerender errors; put `await connection()` or `await io()` before them (`getting-started/caching.md`).

```tsx
import { Suspense } from 'react'
import { connection } from 'next/server'
import { notFound } from 'next/navigation'

export default function Page({ params }: PageProps<'/cases/[id]'>) {
  return (
    <Suspense fallback={<p>Loading case…</p>}>
      <CaseView params={params} />
    </Suspense>
  )
}

async function CaseView({ params }: Pick<PageProps<'/cases/[id]'>, 'params'>) {
  const { id } = await params // runtime data, so it must be inside Suspense
  await connection()          // never start a query during the build
  const c = await getCase(id)
  if (!c) notFound()
  return <h1>{c.title}</h1>
}
```

## 2. Without Cache Components

- `partialPrefetching` "requires `cacheComponents`. Without it, `next dev` and `next build` throw at config validation" (`api-reference/config/next-config-js/partialPrefetching.md`). Remove both.
- The previous model applies (`guides/caching-without-cache-components.md`): `export const dynamic = 'auto' | 'force-dynamic' | 'error' | 'force-static'`, `revalidate`, `fetchCache` are still documented.
- Gotcha: in this model an ORM query with no request-time API counts as static. It runs during `next build` and the result is cached. Every DB-reading route needs `force-dynamic` (or `revalidate = 0`, or `await connection()`). Setting it on the root layout covers all routes.
- With Cache Components on, `dynamic`, `dynamicParams`, `revalidate`, `fetchCache` and `runtime` exports are not supported (`api-reference/file-conventions/route-segment-config/index.md`, `getting-started/route-handlers.md`, `api-reference/config/next-config-js/cacheComponents.md`).

## 3. Server Functions / Actions

Sources: `getting-started/mutating-data.md`, `api-reference/functions/{refresh,updateTag,revalidateTag,revalidatePath}.md`.

- Define with `'use server'` at the top of a file (required when Client Components import the function) or at the top of an async function inside a Server Component.
- Call from a form: `<form action={fn}>` (receives `FormData`). From a button: `<button formAction={fn}>` or `onClick={async () => await fn()}`. Pending state: `useActionState(fn, init)` from `react`.
- Actions are POST only and the client sends them one at a time. Check auth inside the action.
- Refresh afterwards:
  - `refresh()` from `next/cache` (new in v16): "reruns dynamic work for the current route from a Server Action without invalidating server-side cached data". Only callable from Server Actions; throws in Route Handlers. The right call for this app.
  - `router.refresh()` from `useRouter()` (`next/navigation`): the client-side equivalent.
  - `updateTag`, `revalidateTag(tag, 'max')`, `revalidatePath`: only relevant if something is cached.

## 4. Polling

- No dedicated polling guidance for Server Components. The docs point to SWR or TanStack Query against a GET Route Handler (`guides/client-side-data-fetching/index.md`).
- `router.refresh()` re-fetches and re-renders Server Components and "does not invalidate the server-side cache", merging without losing client state (`api-reference/functions/use-router.md`). For an uncached app, `setInterval(() => router.refresh(), 2000)` in a small client component is the least code.
- Always return `clearInterval` from the effect. With Cache Components, routes stay mounted in `<Activity mode="hidden">` after navigating away and effects are cleaned up while hidden (`guides/preserving-ui-state.md`).

## 5. Route Handlers (webhooks)

Sources: `api-reference/file-conventions/route.md`, `getting-started/route-handlers.md`, `route-segment-config/maxDuration.md`.

- Signature: `export async function POST(request: Request | NextRequest, ctx: RouteContext<'/api/x/[id]'>)`. `ctx.params` is a Promise. `RouteContext` is a global type generated by `next dev`, `next build` or `next typegen`.
- Raw body: `await request.text()`. Headers: `request.headers.get('x-signature')`.
- Non-GET methods are never cached. Without Cache Components, GET is uncached by default.
- `export const maxDuration = 60` (seconds) is allowed.
- `refresh()` and `updateTag()` throw in handlers. A webhook cannot refresh pages; the browser's polling picks up the change.

## 6. Typed props

- `PageProps<'/cases/[id]'>`, `LayoutProps<'/cases'>`, `RouteContext<...>` are global helpers with no import, generated into `.next/types` by `next dev`, `next build` or `next typegen` (`getting-started/layouts-and-pages.md`, `api-reference/cli/next.md`).
- For CI type checks: `next typegen && tsc --noEmit`.

```tsx
export default async function Page(props: PageProps<'/cases/[id]'>) {
  const { id } = await props.params
  const sp = await props.searchParams
}
```

## 7. Changes vs Next 15

Source: `guides/upgrading/version-16.md` unless noted.

- Synchronous access to `cookies`, `headers`, `draftMode`, `params`, `searchParams` is fully removed.
- `middleware` is renamed `proxy` (`proxy.ts`, `export function proxy`). It runs on Node.js only.
- `next lint` is removed and `next build` no longer lints. Run ESLint directly.
- Turbopack is the default for `next dev` and `next build`. Opt out with `--webpack` (the docs do not mention `--no-turbopack`). `experimental.turbopack` is now top-level `turbopack`.
- Node 20.9+ and TypeScript 5.1+.
- `serverRuntimeConfig` and `publicRuntimeConfig` are removed; read `process.env` on the server.
- `serverExternalPackages`: `pg` is already on Next's automatic opt-out list. `@electric-sql/pglite` is not; add `serverExternalPackages: ['@electric-sql/pglite']` so its WASM and data files load with native Node `require`.
- Server Action body limit is 1 MB by default (`experimental.serverActions.bodySizeLimit`).

## 8. Tailwind v4

Sources: `getting-started/css.md`, `api-reference/config/next-config-js/turbopack.md`.

- `app/globals.css`: `@import 'tailwindcss';`, imported in `app/layout.tsx`.
- Config: `turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } } }`. The scaffold's extra `as: '*.css'` is harmless and can be dropped.
- No `postcss.config.mjs` is needed with Turbopack.

## Minimal setup for this app (Cache Components off)

```ts
// next.config.ts
import type { NextConfig } from 'next'
const nextConfig: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite'], // pg is already external
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } } },
}
export default nextConfig
```

```tsx
// app/layout.tsx
import './globals.css'
export const dynamic = 'force-dynamic' // every route renders per request
export default function RootLayout({ children }: LayoutProps<'/'>) {
  return <html lang="en"><body>{children}</body></html>
}

// app/cases/[id]/page.tsx
export default async function Page({ params }: PageProps<'/cases/[id]'>) {
  const { id } = await params
  const c = await getCase(id)
  if (!c) notFound()
  return (
    <main>
      <Poller ms={2000} />
      <form action={advanceCase}>
        <input type="hidden" name="id" value={id} />
        <button>Advance</button>
      </form>
    </main>
  )
}
```

```ts
// app/actions.ts
'use server'
import { refresh } from 'next/cache'
export async function advanceCase(formData: FormData) {
  const id = String(formData.get('id'))
  await advance(id) // validate input here
  refresh()         // re-render the current route in the same round trip
}
```

```tsx
// app/poller.tsx
'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
export function Poller({ ms }: { ms: number }) {
  const router = useRouter()
  useEffect(() => {
    const t = setInterval(() => router.refresh(), ms)
    return () => clearInterval(t)
  }, [router, ms])
  return null
}
```

```ts
// app/api/vapi/webhook/route.ts
export const maxDuration = 60
export async function POST(request: Request) {
  const raw = await request.text() // raw body for signature checks
  if (!verify(raw, request.headers)) return new Response('bad signature', { status: 401 })
  await handleEvent(JSON.parse(raw)) // write to Postgres
  return Response.json({ ok: true }) // POST handlers are never cached
}
```
