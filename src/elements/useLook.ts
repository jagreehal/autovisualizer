import { useEffect, useLayoutEffect, useState } from "react"

import { hostOf } from "./host"
import { propertyDefaults } from "./shadow-styles"

import type { RefObject } from "react"

/** Follow a media query, such as the reader's colour scheme. */
export function useMedia(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const change = () => setMatches(media.matches)
    media.addEventListener("change", change)
    return () => media.removeEventListener("change", change)
  }, [query])
  return matches
}

/** The scheme and preset the chart is drawn in, set on its shadow root. `properties` is CSS the root needs beside them. */
export function useLook(
  anchor: RefObject<HTMLElement | null>,
  theme: "light" | "dark" | "auto",
  preset: string | undefined
) {
  const prefersDark = useMedia("(prefers-color-scheme: dark)")
  // A shadcn site's scheme is its `.dark` class, whatever the reader's system says: the colours it hands over are that one's.
  const [pageDark, setPageDark] = useState(prefersDark)
  useLayoutEffect(() => {
    if (preset !== "shadcn") return
    const read = () => setPageDark((hostOf(anchor.current) ?? document.body).closest(".dark") !== null)
    read()
    const observer = new MutationObserver(read)
    // A site can theme a section: any element around the chart may be the one that takes the class.
    for (
      let element: Element | null = hostOf(anchor.current) ?? document.body;
      element !== null;
      element = element.parentElement
    )
      observer.observe(element, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [anchor, preset])
  const dark = theme === "dark" || (theme === "auto" && (preset === "shadcn" ? pageDark : prefersDark))
  // A reader who asks their system for more contrast gets the look built for it, unless the page chose one.
  const moreContrast = useMedia("(prefers-contrast: more)")
  const look = preset ?? (moreContrast ? "contrast" : "pine")

  const [properties, setProperties] = useState("")
  // Theme and the @property fallback live on the shadow root, which portals (tooltips, popovers) share.
  useEffect(() => {
    const root = anchor.current?.getRootNode()
    if (!(root instanceof ShadowRoot)) return
    setProperties(propertyDefaults(root))
    for (const child of root.children) {
      child.classList.toggle("dark", dark)
      // The preset goes where the scheme does, so popovers outside the chart's own box take it too.
      if (child instanceof HTMLElement) child.dataset["preset"] = look
    }
  }, [anchor, dark, look])
  return { dark, look, properties }
}
