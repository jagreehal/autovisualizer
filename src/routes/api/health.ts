import { createFileRoute } from "@tanstack/react-router"

/** Liveness of the app. It keeps nothing, so there is nothing else to be up. */
export const Route = createFileRoute("/api/health")({
  server: { handlers: { GET: () => Response.json({ ok: true }) } }
})
