import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { nitro } from "nitro/vite"
import { mcpUseTanStackStart } from "mcp-use/tanstack-start/vite"
import { defineConfig } from "vite"

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    // The app as an MCP app: src/mcp/server.ts and its views, served at /mcp by routes/mcp.$.ts.
    ...mcpUseTanStackStart(),
    tanstackStart(),
    // Deployment target. Nitro picks the preset from the environment: Vercel on
    // `vercel build`, plain Node elsewhere. Serves the /api routes, and the
    // <auto-visualizer> embed (public/embed) to other sites' pages.
    nitro({
      routeRules: {
        "/embed/**": { headers: { "access-control-allow-origin": "*" } },
        // Vercel serves the docs' first page at /docs/ alone.
        "/docs": { redirect: "/docs/" }
      }
    }),
    viteReact()
  ],
  worker: { format: "es" }
})
