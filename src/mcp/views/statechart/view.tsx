/** The chart a `show-statechart` call returns, drawn in the conversation. */
import { Schema } from "effect"
import { useOpenExternal, useToolContext, useViewTheme } from "mcp-use/react"
import { useState } from "react"

import { ChartOutput } from "../../chart"

import Statechart from "@/elements/Statechart"
import "@/fonts.css"
import "@/styles.css"

// The chart takes plain JSON it may keep; what the tool sent is read-only.
const ownCopy = (definition: (typeof ChartOutput.Type)["definition"]): Record<string, never> =>
  JSON.parse(JSON.stringify(definition))
const decode = Schema.decodeUnknownOption(ChartOutput)

interface ThroughHostProps {
  readonly className: string | undefined
  readonly children: React.ReactNode
}

/** The view is sandboxed, so links open through the host. The address shows too: a host can open none, or say no. */
function ThroughHost({ className, children }: ThroughHostProps) {
  const openExternal = useOpenExternal()
  const [address, setAddress] = useState<string>()
  const openLink = (event: React.MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest("a") : null
    if (link === null) return
    event.preventDefault()
    setAddress(link.href)
    openExternal({ url: link.href }).catch(() => undefined)
  }
  return (
    <div className={className} onClickCapture={openLink}>
      {children}
      <p role="status" className="bg-background px-4 text-sm wrap-anywhere text-foreground select-all">
        {address}
      </p>
    </div>
  )
}

export default function StatechartView() {
  const tool = useToolContext()
  const theme = useViewTheme()
  if (tool.status === "pending") return <p className="p-4 text-sm text-muted-foreground">Drawing the statechart…</p>
  if (tool.status === "error")
    return (
      <p role="alert" className="p-4 text-sm text-destructive">
        {tool.error.message}
      </p>
    )
  const chart = decode(tool.toolOutput)
  if (chart._tag === "None")
    return (
      <p role="alert" className="p-4 text-sm text-destructive">
        The tool returned no chart to draw.
      </p>
    )
  const { definition, state, events, caption, details, stateDetails, base, walkthrough, preset, direction } =
    chart.value
  return (
    <ThroughHost className={theme === "dark" ? "dark" : undefined}>
      <main style={{ height: walkthrough === undefined ? 480 : 540 }}>
        <Statechart
          definition={ownCopy(definition)}
          state={state}
          // As a list: an event's name may have a space in it.
          events={events === undefined ? undefined : JSON.stringify(events)}
          caption={caption}
          details={details === undefined ? undefined : ownCopy(details)}
          stateDetails={stateDetails === undefined ? undefined : ownCopy(stateDetails)}
          base={base === undefined ? undefined : ownCopy(base)}
          walkthrough={walkthrough?.map((step) => ({ ...step }))}
          preset={preset}
          direction={direction}
          theme={theme}
        />
      </main>
    </ThroughHost>
  )
}
