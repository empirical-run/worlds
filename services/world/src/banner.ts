import type { World } from "@worlds/db";

const STYLE = `
:root { --worlds-banner-height: 32px; }
.worlds-banner { box-sizing: border-box; height: var(--worlds-banner-height); display: flex; align-items: center; gap: 12px; padding: 0 12px 0 14px; background: repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.05) 0 8px, transparent 8px 16px), #3243c0; border-bottom: 1px solid #22308f; color: #fff; font: 500 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; white-space: nowrap; overflow: hidden; position: relative; z-index: 2147483647; }
.worlds-banner a { color: inherit; text-decoration: none; }
.worlds-banner .worlds-world { display: flex; align-items: center; gap: 8px; min-width: 0; }
.worlds-banner .worlds-world svg { flex-shrink: 0; fill: currentColor; }
.worlds-banner .worlds-pill { flex-shrink: 0; padding: 3px 6px; border-radius: 4px; background: #fff; color: #3243c0; font-size: 10px; font-weight: 700; letter-spacing: 0.06em; }
.worlds-banner .worlds-world span:last-child { overflow: hidden; text-overflow: ellipsis; color: rgba(255, 255, 255, 0.8); }
.worlds-banner .worlds-world strong { color: #fff; font-weight: 600; }
.worlds-banner .worlds-world code { margin-left: 6px; font: 500 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: rgba(255, 255, 255, 0.7); }
.worlds-banner .worlds-world:hover strong { text-decoration: underline; text-underline-offset: 2px; }
.worlds-banner nav { display: flex; align-items: center; gap: 2px; flex-shrink: 0; padding-left: 12px; border-left: 1px solid rgba(255, 255, 255, 0.25); }
.worlds-banner nav a { padding: 5px 8px; border-radius: 4px; color: rgba(255, 255, 255, 0.75); }
.worlds-banner nav a:hover { color: #fff; background: rgba(255, 255, 255, 0.14); }
.worlds-banner nav a[aria-current="page"] { color: #fff; background: rgba(12, 13, 16, 0.3); }
.worlds-banner .worlds-back { margin-left: auto; flex-shrink: 0; color: rgba(255, 255, 255, 0.8); }
.worlds-banner .worlds-back:hover { color: #fff; }
`;

const LOGO = `<svg viewBox="2 12 28 10" width="25" height="9" aria-hidden="true"><mask id="worlds-banner-logo-gap"><rect x="2" y="12" width="28" height="10" fill="#fff"/><circle cx="20" cy="22" r="11.5" fill="#000"/></mask><path fill-opacity="0.45" mask="url(#worlds-banner-logo-gap)" d="M2 22a10 10 0 0 1 20 0z"/><path d="M10 22a10 10 0 0 1 20 0z"/></svg>`;

export type BannerLink = { name: string; title: string; url: string };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function bannerHtml(
  current: string,
  world: World,
  links: readonly BannerLink[],
  makeworldsUrl: string,
): string {
  const tabs = links
    .map(
      (link) =>
        `<a href="${escapeHtml(link.url)}"${link.name === current ? ' aria-current="page"' : ""}>${escapeHtml(link.title)}</a>`,
    )
    .join("");
  return `<div class="worlds-banner" role="navigation" aria-label="Worlds"><a class="worlds-world" href="${escapeHtml(makeworldsUrl)}/worlds/${escapeHtml(world.id)}">${LOGO}<span class="worlds-pill">REPLICA</span><span>in <strong>${escapeHtml(world.name)}</strong><code>${escapeHtml(world.id)}</code></span></a><nav aria-label="Services in this world">${tabs}</nav><a class="worlds-back" href="${escapeHtml(makeworldsUrl)}/worlds">Back to Worlds</a></div>`;
}

export function withBanner(
  response: Response,
  current: string,
  world: World,
  links: readonly BannerLink[],
  makeworldsUrl: string,
  serviceStyle = "",
): Response {
  if (
    !response.headers.get("content-type")?.includes("text/html") ||
    response.headers.get("x-worlds-banner") === "off"
  ) {
    return response;
  }
  const banner = bannerHtml(current, world, links, makeworldsUrl);
  return new HTMLRewriter()
    .on("head", {
      element(element) {
        element.append(`<style>${STYLE}${serviceStyle}</style>`, { html: true });
      },
    })
    .on("body", {
      element(element) {
        element.prepend(banner, { html: true });
      },
    })
    .transform(response);
}

export function signInPage(name: string, world: World, makeworldsUrl: string): Response {
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to see this ${name}</title><style>body { margin: 0; font: 14px/20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #172b4d; } main { max-width: 420px; margin: 96px auto; padding: 0 20px; text-align: center; } h1 { font-size: 20px; font-weight: 600; } a { color: #0c66e4; } @media (prefers-color-scheme: dark) { body { background: #1d2125; color: #b6c2cf; } a { color: #579dff; } }</style></head><body><main><h1>Sign in to see this ${name}</h1><p>Only members of the team that owns this world can see its ${name} pages.</p><p><a href="${escapeHtml(makeworldsUrl)}/account">Sign in to Worlds</a></p></main></body></html>`,
    {
      status: 401,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    },
  );
}
