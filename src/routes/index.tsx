import { createFileRoute } from "@tanstack/react-router"

import { Landing } from "@/landing/Landing"

const ABOUT =
  "Draws XState v6 machines from your code as statecharts people can step through: in docs, in pull requests, in a conversation, and over a running machine."

const TITLE = "Autovisualizer: step through your state machines"
const SITE = "https://auto-visualizer.vercel.app"

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: ABOUT },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Autovisualizer" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: ABOUT },
      { property: "og:url", content: `${SITE}/` },
      { property: "og:image", content: `${SITE}/og.png` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content: "A statechart of a sign-up flow, stepped through on the Autovisualizer page."
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: ABOUT },
      { name: "twitter:image", content: `${SITE}/og.png` }
    ],
    links: [
      { rel: "canonical", href: `${SITE}/` },
      // The page for a model: what this is and where each part is documented.
      { rel: "alternate", type: "text/markdown", href: "/llms.txt", title: "Autovisualizer for language models" }
    ],
    // The charts on the page are the embed, loaded as any site loads it.
    scripts: [{ type: "module", src: "/embed/embed.js" }]
  }),
  component: Landing
})
