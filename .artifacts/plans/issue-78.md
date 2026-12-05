# Plan: Remove the three local SEO landing pages (#78)

## Repository
theaussie86/wa-website (branch `factory/issue-78-e1d710518b71`, rebase/merge onto current `origin/main` = `98035d3` first; that commit only touches ADR 0003 and `blog/[slug]`, no overlap).

## Goal
`/prozessautomatisierung-allgaeu`, `/ki-beratung-bayern` and `/softwareentwicklung-dach` no longer exist as pages. Each answers with a **308 to `/leistungen`**. The sitemap no longer lists them, JSON-LD has no URL pointing at them, and the local-SEO code (`src/app/_components/local-seo/`, `src/lib/local-seo-data.ts`) is gone. `npm run typecheck` and `npm run build` pass, and a grep for the three slugs or `local-seo` in `src/` comes back empty except for the redirect entries in `next.config.ts`.

Decision basis: Search Console numbers (0 clicks in 16 months, 21 impressions, no local queries; comment on #78) and Christoph's decision of 05.12.2026: "ja redirects fallen auf /leistungen".

## Scope
**In:** redirects, sitemap, JSON-LD service URLs, deleting the routes and local-SEO code, updating the docs that describe these pages (ADR 0001, `docs/messaging/nordstern.md`).
**Out:** the OG image part of #67 (separate, independent), `/leistungen` content, `/tools/roi-rechner`, `/second-brain-anleitung`, the `public/services/*.webp` assets (still used elsewhere; the `.png` paths in `local-seo-data.ts` point at files that do not exist anyway).

## Phase 1: Redirects
**`next.config.ts`** inside `redirects()` (currently L11-L16), add after the `ki-check-handwerk` entry, with a comment in the file's existing style:
```ts
// Lokale SEO-Landingpages entfernt (05.12.2026, #78): 0 Klicks in 16 Monaten
// laut Search Console. Die Leistungen stehen gesammelt auf /leistungen.
{ source: "/prozessautomatisierung-allgaeu", destination: "/leistungen", permanent: true },
{ source: "/ki-beratung-bayern", destination: "/leistungen", permanent: true },
{ source: "/softwareentwicklung-dach", destination: "/leistungen", permanent: true },
```
`permanent: true` gives 308, matching the existing entries. Exact paths (no `:path*`): the pages never had sub-paths, same as the `/ki-mitarbeiter` entry.

## Phase 2: Sitemap and JSON-LD
- **`src/app/sitemap.ts`** L47-L64: delete the `// Local SEO Landing Pages` comment and the three entries. Nothing else changes.
- **`src/app/_components/json-ld.tsx`** `servicesSchemas` (L213-L240): change the `path` argument of `software-nach-mass` (L216, `"/softwareentwicklung-dach"`) and `prozessautomatisierung` (L230, `"/prozessautomatisierung-allgaeu"`) to `"/leistungen"`. Keep both entries, because the services are still offered. `@id` stays unique (`/leistungen#software-nach-mass`, `/leistungen#prozessautomatisierung`).

## Phase 3: Delete the pages and the local-SEO code
Delete:
- `src/app/prozessautomatisierung-allgaeu/` (only `page.tsx`)
- `src/app/ki-beratung-bayern/` (only `page.tsx`)
- `src/app/softwareentwicklung-dach/` (only `page.tsx`)
- `src/app/_components/local-seo/` (`google-maps-embed.tsx`, `local-business-schema.tsx`, `local-hero.tsx`, `local-seo-page.tsx`)
- `src/lib/local-seo-data.ts`

Verified at `b9f5359`: these files are imported only by each other, by the three `page.tsx`, by `sitemap.ts` and by `json-ld.tsx` (by path string only). Nothing else imports them. `BASE_URL` from `local-seo-data.ts` is only used by the three deleted pages.

## Phase 4: Docs
- **`docs/adr/0001-keep-local-seo-page-as-monolith.md`**: the component it is about is deleted. Add at the top, under the title: `**Status:** Obsolet seit 05.12.2026. Die Komponente ist mit den lokalen SEO-Landingpages entfernt (#78).` Keep the ADR number, don't delete the file.
- **`docs/messaging/nordstern.md`**: replace the section `## SEO-Landingpages (\`local-seo-data.ts\`)` (L197 up to the `---` before `## Noch offen`) with one line: `Die lokalen SEO-Landingpages sind seit 05.12.2026 entfernt und leiten auf /leistungen um (#78).` In `## Noch offen`, remove the part of the last bullet that refers to `local-seo-data.ts`. If the bullet then says nothing, remove it.

## Verification (run all)
```bash
npm ci
npm run typecheck
npm run build
grep -rn "prozessautomatisierung-allgaeu\|ki-beratung-bayern\|softwareentwicklung-dach\|local-seo\|LocalSeo" src next.config.ts
#   expected: only the three redirect lines in next.config.ts
```
Smoke test against the production build (same as CI, `.github/workflows/ci.yml` L72-L95):
```bash
cp -r public _posts .next/standalone/ && mkdir -p .next/standalone/src && cp -r src/content .next/standalone/src/content
PORT=3000 HOSTNAME=0.0.0.0 node .next/standalone/server.js &
for p in /prozessautomatisierung-allgaeu /ki-beratung-bayern /softwareentwicklung-dach; do
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://localhost:3000$p
done   # expected each: 308 http://localhost:3000/leistungen
curl -s http://localhost:3000/sitemap.xml | grep -c "allgaeu\|bayern\|dach"   # expected 0
curl -s http://localhost:3000/ | grep -o '"url":"[^"]*leistungen"' | head      # JSON-LD now points at /leistungen
npm run check:ssr -- http://localhost:3000 / /leistungen
kill %1
```
No test framework exists in the repo (`package.json` has no `test` script), so these checks are the proof.

## Risks
- **Redirect chain or loop:** `/leistungen` itself must not redirect. Check that the curl for `/leistungen` returns 200 (`check:ssr` covers it).
- **Missed import:** a missed reference to `local-seo-data` would break the build. `npm run build` and the grep catch it.
- **308 is effectively a one-way door** (search engines cache it). This was decided explicitly, the risk is accepted.

## Assumptions
- Redirect target for all three is `/leistungen`, including `/ki-beratung-bayern` (not `/ki-arbeitsplatz`), as decided by Christoph.
- JSON-LD `Service` entries are re-pointed, not removed. #66 step 4 said "remove", but `/leistungen` stays and still offers these services (#78 "Bereits entschieden").
- Exact-path redirects without `:path*`, matching `/ki-mitarbeiter`.
- CI's `check:ssr` list doesn't contain these pages, so it doesn't change. No new CI step for redirects (no precedent for the existing redirects either).
- ADR 0001 gets an "obsolete" note instead of being deleted, so the decision record survives.
- Closing #66 and ticking #67 item 1 happens via the PR description (`Fixes #78`, `Fixes #66`, `Ref #67`), not by a separate step.

## Open questions
None.
