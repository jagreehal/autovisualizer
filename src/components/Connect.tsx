import { ArrowUpRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

import { Snippet } from "./Snippet"

const MCP = "https://auto-visualizer.vercel.app/mcp"
const ADD_TO_CLAUDE = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Autovisualizer&connectorUrl=${encodeURIComponent(MCP)}`
const GUIDE = "https://github.com/jagreehal/autovisualizer/blob/main/docs/agents.md"

/** How to use the charts from an assistant: the MCP server for a chat, the skills for a coding agent. */
export function Connect() {
  return (
    <div className="flex max-w-3xl flex-col gap-6 text-sm">
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">In a chat: the MCP server</h3>
        <p className="text-muted-foreground">
          Ask for a statechart and Claude draws it in the conversation, to step through. Coding agents in a terminal get
          it in words. It needs no account.
        </p>
        <Button asChild className="self-start">
          <a href={ADD_TO_CLAUDE} target="_blank" rel="noreferrer">
            Add to Claude <ArrowUpRightIcon />
          </a>
        </Button>
        <p className="text-muted-foreground">Any other client takes this address:</p>
        <Snippet code={MCP} label="the MCP address" />
        <Snippet
          code={`claude mcp add --transport http --scope user autovisualizer ${MCP}`}
          label="the Claude Code command"
        />
        <Snippet code={`codex mcp add autovisualizer --url ${MCP}`} label="the Codex command" />
      </section>
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">In your code: the skills</h3>
        <p className="text-muted-foreground">
          Your coding agent learns to embed a chart in your docs, and to add the statechart review to your pull
          requests.
        </p>
        <Snippet code="npx skills add jagreehal/autovisualizer" label="the skills command" />
      </section>
      <a href={GUIDE} target="_blank" rel="noreferrer" className="self-start underline underline-offset-4">
        Cursor, VS Code and what to ask
      </a>
    </div>
  )
}
