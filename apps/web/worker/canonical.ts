const LEGACY_PATHS: Record<string, string> = {
  "/index.html": "/",
  "/docs/index.html": "/docs",
  "/privacy.html": "/privacy",
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function canonicalRedirect(method: string, url: URL): Response | null {
  if (method !== "GET" && method !== "HEAD") {
    return null;
  }
  const canonical = new URL(url);
  if (canonical.protocol === "http:" && !LOCAL_HOSTS.has(canonical.hostname)) {
    canonical.protocol = "https:";
  }
  canonical.pathname =
    LEGACY_PATHS[canonical.pathname] ?? canonical.pathname.replace(/(.)\/+$/, "$1");
  return canonical.href === url.href ? null : Response.redirect(canonical.href, 301);
}
