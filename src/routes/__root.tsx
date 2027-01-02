import { HeadContent, Scripts, createRootRoute } from "@tanstack/react-router"

import geist from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url"

import fontsCss from "../fonts.css?url"
import appCss from "../styles.css?url"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Autovisualizer" }
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      // Before the styles that name it, so headings don't wrap again as it arrives.
      { rel: "preload", as: "font", type: "font/woff2", href: geist, crossOrigin: "anonymous" },
      { rel: "stylesheet", href: fontsCss },
      { rel: "stylesheet", href: appCss }
    ]
  }),
  shellComponent: RootDocument
})

const SCHEME = `try{var k=localStorage.getItem("autovisualizer:theme");document.documentElement.classList.toggle("dark",!(k==="light"||(!k&&matchMedia("(prefers-color-scheme: light)").matches)))}catch(e){}`

function RootDocument({ children }: { readonly children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        {/* Before anything paints: a reader who chose light, or whose system is light, never sees a dark flash. */}
        <script dangerouslySetInnerHTML={{ __html: SCHEME }} />
        <HeadContent />
      </head>
      {/* Browser extensions add attributes to <body> before hydration. */}
      <body suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
