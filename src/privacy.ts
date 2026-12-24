// The privacy note is a static page (privacy.html) served at /privacy and
// /privacy.html. Some hosts redirect a direct asset fetch for /privacy.html
// to the clean URL /privacy, which is this same Worker route. Follow that one
// redirect so the page loads instead of looping; anything else falls back to
// the normal asset path.
export async function privacyPage(
  assets: { fetch: (req: Request) => Promise<Response> },
  req: Request,
  url: URL,
): Promise<Response | null> {
  const page = await assets.fetch(new Request(new URL('/privacy.html', url).toString(), req))
  if (page.status === 200) return page
  if (page.status < 300 || page.status >= 400) return null
  const location = page.headers.get('location')
  const next = location ? new URL(location, url) : null
  if (!next || next.origin !== url.origin || next.pathname !== '/privacy') return null
  const clean = await assets.fetch(new Request(next.toString(), { method: 'GET', headers: req.headers }))
  return clean.status === 200 ? clean : null
}
