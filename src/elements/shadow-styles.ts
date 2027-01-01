/** What a stylesheet can't do inside a shadow root: its fonts, and the defaults of its properties. */
// Inlined as data: URLs so the embed is one script: pages whose Content Security Policy only allows scripts from
// the CDN (sandboxed iframes, Claude artifacts, locked-down docs sites) still get the fonts.
import sansUrl from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?inline"
import monoUrl from "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?inline"

/**
 * Shadow roots ignore `@property`, which leaves Tailwind's ring and shadow variables
 * unset. Tailwind's own fallback for that sets them on every element; do the same,
 * from whatever `@property` rules the shadow root's stylesheets carry.
 */
export const propertyDefaults = (root: ShadowRoot) => {
  const declarations = root.adoptedStyleSheets
    .flatMap((sheet) => [...sheet.cssRules])
    .filter((rule) => rule instanceof CSSPropertyRule)
    .map((rule) => `${rule.name}:${rule.initialValue ?? "initial"}`)
  return `@layer properties{*,::before,::after,::backdrop{${declarations.join(";")}}}`
}

// @font-face is ignored inside a shadow root, and the layout measures labels in these fonts,
// so register them on the page. Latin subsets only; other scripts use the fallback font.
for (const [family, url] of [
  ["Geist Variable", sansUrl],
  ["Geist Mono Variable", monoUrl]
]) {
  document.fonts.add(new FontFace(family, `url(${url})`, { weight: "100 900", display: "swap" }))
}

export const HOST = `:host,[data-mountly-root]{height:100%;-webkit-tap-highlight-color:transparent}button{touch-action:manipulation}`
