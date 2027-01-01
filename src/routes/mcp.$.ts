import { createFileRoute } from "@tanstack/react-router"
import { createTanStackStartHandler } from "mcp-use/tanstack-start"

// The MCP endpoint: src/mcp/server.ts, served by this app's own server.
const handler = createTanStackStartHandler()

export const Route = createFileRoute("/mcp/$")({
  server: { handlers: { ANY: ({ request }) => handler(request) } }
})
