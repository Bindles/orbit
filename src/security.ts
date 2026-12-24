// HTTP security headers for every Worker response. The hosted preview serves
// static files through the Worker, so its CSP comes from this code, not from
// the generated _headers file that local Wrangler uses for static files.

const PLAIN_CSP = "default-src 'none'; frame-ancestors 'self'"

// Scripts come only from this origin, and the one inline boot style is
// allowed by its build-time hash. connect-src lists only this origin and the
// known same-site WebSocket hosts: no bare https:/ws:/wss: wildcards.
export function appCsp(styleHash: string): string {
  return `default-src 'self'; script-src 'self'; style-src 'self' 'sha256-${styleHash}'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws://127.0.0.1:8787 ws://localhost:8787 wss://orbit-1e0esj.freebuff.site wss://orbit-1e0esj-preview.freebuff.site; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`
}

// A service worker is bound by the CSP of its script response. Give /sw.js
// the app policy so connect-src lets it fetch the shell; the plain policy
// (default-src 'none') blocks every worker fetch.
function cspFor(pathname: string, contentType: string, appCspValue: string): string {
  return contentType.toLowerCase().includes('text/html') || pathname === '/sw.js' ? appCspValue : PLAIN_CSP
}

function applySecurity(headers: Headers, url: URL, req: Request, csp: string): void {
  headers.set('x-content-type-options', 'nosniff')
  headers.set('referrer-policy', 'same-origin')
  headers.set('x-frame-options', 'SAMEORIGIN')
  headers.set('permissions-policy', 'microphone=(self), camera=(self), geolocation=()')
  headers.set('content-security-policy', csp)
  const https =
    url.protocol === 'https:' || (req.headers.get('x-forwarded-proto') || '').toLowerCase() === 'https'
  if (https) headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains')
}

export function secure(res: Response, req: Request, url: URL, appCspValue: string): Response {
  const headers = new Headers(res.headers)
  const type = res.headers.get('content-type') || ''
  const csp = cspFor(url.pathname, type, appCspValue)
  applySecurity(headers, url, req, csp)
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}
