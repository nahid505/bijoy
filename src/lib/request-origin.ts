/**
 * The address the browser used, for redirects from the middleware. Behind Passenger / LiteSpeed (cPanel)
 * `req.nextUrl` holds the app's internal address (localhost:PORT), so the Host header decides — as it does
 * for server actions. A missing or malformed header keeps the address Next.js saw.
 */
export function requestOrigin(headers: Headers, url: { protocol: string; host: string }, https: boolean): string {
  const first = (name: string) => headers.get(name)?.split(",")[0].trim() || undefined;
  const forwarded = first("x-forwarded-host") ?? first("host");
  const host = forwarded && /^([a-z0-9._-]+|\[[0-9a-f:.]+\])(:\d{1,5})?$/i.test(forwarded) ? forwarded : url.host;
  const proto = https || first("x-forwarded-proto") === "https" ? "https:" : url.protocol;
  return `${proto}//${host}`;
}
