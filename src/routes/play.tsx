import { createFileRoute } from "@tanstack/react-router"

import { App } from "@/app/App"

export const Route = createFileRoute("/play")({
  head: () => ({
    meta: [{ title: "Playground · Autovisualizer" }],
    // The chart is the embed, loaded as any site loads it.
    scripts: [{ type: "module", src: "/embed/embed.js" }]
  }),
  // The worker and the saved machine are the browser's.
  ssr: false,
  component: App
})
