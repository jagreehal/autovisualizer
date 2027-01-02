import { Effect, ManagedRuntime } from "effect"
import {
  ChevronDownIcon,
  ClipboardPasteIcon,
  DownloadIcon,
  EllipsisIcon,
  MoonIcon,
  PaletteIcon,
  PlayIcon,
  PlugIcon,
  SunIcon,
  XIcon
} from "lucide-react"
import { createElement, useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { diffGraphs } from "@/canvas/diff"
import { layout } from "@/canvas/layout"
import { themeOn } from "@/canvas/palette"
import { toSvg } from "@/canvas/svg"
import { Connect } from "@/components/Connect"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Toaster } from "@/components/ui/sonner"
import { Textarea } from "@/components/ui/textarea"
import checkoutExample from "@/examples/checkout.ts?raw"
import playerExample from "@/examples/player.ts?raw"
import uploadExample from "@/examples/upload.ts?raw"
import { MachineWorker } from "@/machine/client"
import { codeFromDefinition, codeFromMermaid } from "@/machine/definition"
import { allStates } from "@/machine/graph"
import { unreachableStates } from "@/machine/reach"
import { Preset } from "@/mcp/chart"
import { autosave, forgetLink, initialDocument, LONG_LINK, saveFile, shareLink } from "@/storage/document"

import { embedSnippet } from "./embed"
import { useEmbedHeight } from "./embed-height"
import { testSteps } from "./test-steps"
import { useLook, useTheme } from "./theme"

import type { ChartState, RunStep } from "@/elements/Statechart"
import type { MachineGraph } from "@/machine/graph"
import type { Session } from "@/storage/document"

const EXAMPLES = { checkout: checkoutExample, upload: uploadExample, player: playerExample }

/** Reads the machines in what was pasted. The chart itself is the embed, which runs the code again in its own worker. */
const runtime = ManagedRuntime.make(MachineWorker.layer)

/** What the page calls on the chart: the element's own API. */
type Chart = HTMLElement & {
  whenReady(): Promise<ChartState>
  send(event: string | { type: string }): Promise<ChartState>
  getRun(): ReadonlyArray<RunStep>
}

interface Drawn {
  /** A new one for each drawing, so the same code drawn again starts afresh. */
  readonly key: number
  readonly code: string
  readonly machines: ReadonlyArray<MachineGraph>
  readonly at: number
  readonly input: Session["input"] | undefined
  readonly base: Session["base"] | undefined
  readonly events: ReadonlyArray<string>
  /** What it was drawn from, as it was given: the box may hold something else by now. */
  readonly source: string
}

/** A state diagram, after any front matter and comments. */
const MERMAID = /^\s*(?:---\r?\n[\s\S]*?\n---\s*\n\s*)?(?:%%.*\n\s*)*stateDiagram/

/** Machine code from what was pasted or opened: code as it is, a MachineJSON definition or a Mermaid diagram converted. */
function codeFrom(text: string, fileName = "") {
  if (fileName.endsWith(".json") || text.trimStart().startsWith("{"))
    return codeFromDefinition(text, fileName || "machine.json")
  if (/\.(mmd|mermaid)$/.test(fileName) || MERMAID.test(text)) return codeFromMermaid(text, fileName || "diagram")
  return Effect.succeed(text)
}

function summaryOf(graph: MachineGraph) {
  const counts = [
    [allStates(graph.root).length - 1, "states"],
    [graph.edges.length, "transitions"],
    [graph.edges.filter((edge) => edge.inferred).length, "inferred"],
    [unreachableStates(graph).size, "unreachable"],
    [graph.unresolved.length, "unresolved"]
  ] as const
  return counts.flatMap(([count, what], i) => (i < 2 || count > 0 ? [`${count} ${what}`] : [])).join(" · ")
}

/** What went wrong, by the worker's name for it. */
const PROBLEMS = new Map([
  ["CompileError", "That code has a syntax error"],
  ["RunError", "That code stopped with an error"],
  ["NoMachineError", "No machine in that code"],
  ["Timeout", "That code took too long"]
])

const copied = (text: string, what: string, description?: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toast.success(what, { description }),
    () => toast.error("The browser didn't allow copying")
  )

const selectAll = (box: HTMLTextAreaElement | null) => box?.select()

const baseOf = async (base: NonNullable<Session["base"]>) => {
  const { drawDefinition } = await import("@/machine/in-page")
  return Effect.runPromise(drawDefinition(JSON.stringify(base)))
}

export function App() {
  const [theme, toggleTheme] = useTheme()
  const [initial] = useState(() => initialDocument(checkoutExample))
  const [preset, setPreset] = useLook(initial.session.preset)
  const [text, setText] = useState(initial.session.code)
  // Code from a share link was written by someone else: show it, run it only on request.
  const [pending, setPending] = useState(initial.fromLink)
  const [open, setOpen] = useState(initial.fromLink)
  const [drawn, setDrawn] = useState<Drawn>()
  const [run, setRun] = useState<ReadonlyArray<RunStep>>([])
  const chart = useRef<Chart>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const graph = drawn?.machines[drawn.at]
  /** Counts what is typed: a draw that began at an earlier count leaves the newer text in the box alone. */
  const edits = useRef(0)

  /** Draw `source`, and keep it. What can't be read says why, and the chart before it stays. */
  const draw = async (source: string, session?: Session, fileName?: string) => {
    const began = edits.current
    const result = await runtime.runPromise(
      codeFrom(source, fileName).pipe(
        Effect.flatMap((code) =>
          MachineWorker.use((worker) => worker.load(code)).pipe(Effect.map(({ machines }) => ({ code, machines })))
        ),
        Effect.result
      )
    )
    if (result._tag === "Failure") {
      const error = result.failure
      const title =
        error._tag === "WorkerError"
          ? (PROBLEMS.get(error.reason) ?? "That code couldn't be run")
          : "Not a machine definition"
      toast.error(title, { description: error.message })
      return false
    }
    const { code, machines } = result.success
    // A file that was converted is kept as the code it became, which needs no file name to be read again.
    const kept = fileName === undefined ? source : code
    if (edits.current === began) {
      setText(kept)
      autosave(kept)
    }
    // Run, so this browser's now: a reload opens it from the autosave, not from the link it came by.
    // A comparison isn't autosaved, so its link stays and a reload opens it again.
    if (session?.base === undefined) forgetLink()
    setRun([])
    setDrawn((before) => ({
      key: (before?.key ?? 0) + 1,
      code,
      machines,
      at: Math.max(
        machines.findIndex((machine) => machine.id === session?.machine),
        0
      ),
      input: session?.input,
      base: session?.base,
      events: session?.events ?? [],
      source: kept
    }))
    return true
  }

  /** Close the box on what was drawn from it, unless more has been typed. */
  const closeAt = (began: number) => (ok: boolean) => {
    if (ok && edits.current === began) setOpen(false)
  }

  /** Draw what is in the box: a link's code picks up where its author was, unless it has been changed since. */
  const drawText = () => {
    // Asked for, so no longer waiting, whatever comes of it.
    setPending(false)
    void draw(text, pending && text === initial.session.code ? initial.session : undefined).then(closeAt(edits.current))
  }

  /** Draw something else in place of what is here, with a way back. */
  const replace = async (next: string, what: string, fileName?: string) => {
    const previous = text
    const close = closeAt(edits.current)
    if (!(await draw(next, undefined, fileName))) return
    close(true)
    toast(what, { action: { label: "Undo", onClick: () => void draw(previous) } })
  }

  // Draw whatever was loaded (share link, autosave or example) once, on mount.
  const loaded = useRef(false)
  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    if (initial.broken)
      toast.error("That link couldn't be read", {
        description: "It may have been cut short on the way. Showing what this browser last had."
      })
    if (!initial.fromLink) void draw(text, initial.session).then((ok) => ok || setOpen(true))
  })

  const height = useEmbedHeight(graph)

  // Follow the chart: what has been sent is what sharing, saving and copying work from.
  useEffect(() => {
    const element = chart.current
    if (element === null || drawn === undefined) return
    const follow = () => setRun(element.getRun())
    element.addEventListener("chart-ready", follow)
    element.addEventListener("chart-change", follow)
    // A link's events are sent as clicks are, so its reader can undo them and start over.
    if (drawn.events.length > 0)
      void customElements
        .whenDefined("auto-visualizer")
        .then(() => element.whenReady())
        .then(async () => {
          for (const eventJson of drawn.events) await element.send(JSON.parse(eventJson))
        })
        .catch(() => toast.error("The events in that link couldn't all be sent"))
    return () => {
      element.removeEventListener("chart-ready", follow)
      element.removeEventListener("chart-change", follow)
    }
  }, [drawn])

  const sent = run.flatMap((step) => (step.event === undefined ? [] : [JSON.stringify(step.event)]))
  const input = drawn?.input

  const share = () => {
    const link = shareLink({
      code: drawn?.source ?? text,
      ...(graph === undefined || drawn?.at === 0 ? undefined : { machine: graph.id }),
      ...(drawn?.base === undefined ? undefined : { base: drawn.base }),
      ...(input === undefined ? undefined : { input }),
      ...(sent.length === 0 ? undefined : { events: sent }),
      // The default too, or the reader would see their own look in its place.
      preset: preset ?? "pine"
    })
    if (link.length > LONG_LINK)
      return copied(
        link,
        "Link copied, but it is long",
        `${link.length.toLocaleString()} characters. Some chat and mail apps cut links this long: Save writes a file to send instead.`
      )
    const events = `${sent.length} event${sent.length === 1 ? "" : "s"}`
    copied(link, "Link copied", sent.length > 0 ? `It reopens here, ${events} in.` : undefined)
  }

  /** The chart as an SVG: where the machine is now, or animated through every event sent. */
  const exportSvg = async (animated: boolean) => {
    if (graph === undefined) return
    const labels = new Map(graph.edges.map((edge) => [edge.eventJson, edge.label]))
    const frames = (animated ? run : run.slice(-1)).map(({ event, active }) => ({
      active,
      caption: event === undefined ? "start" : (labels.get(JSON.stringify(event)) ?? String(event["type"]))
    }))
    // As it is on screen: a comparison keeps what was removed.
    const diffed = drawn?.base === undefined ? undefined : diffGraphs(await baseOf(drawn.base), graph)
    // With a row for the title, which toSvg draws.
    const laid = await layout(diffed?.graph ?? graph, "RIGHT", true, undefined, diffed?.changes)
    const svg = toSvg(laid, frames, {
      changes: diffed?.changes,
      title: `${graph.id} statechart`,
      theme: themeOn(document.documentElement, theme, preset)
    })
    await saveFile(svg, `${graph.id}${animated ? ".animated" : ""}.svg`, "svg")
  }

  const copyTest = () =>
    graph &&
    copied(
      testSteps(
        graph.id,
        JSON.stringify(input ?? {}),
        run.map((step) => ({
          eventJson: step.event === undefined ? undefined : JSON.stringify(step.event),
          valueJson: JSON.stringify(step.value)
        }))
      ),
      "Test copied",
      "The chart runs no invoked actors or timers: in the test, send their events yourself."
    )

  const openFile = async (file: File | undefined) => {
    if (file !== undefined) await replace(await file.text(), `Opened ${file.name}`, file.name)
  }

  const label = "max-md:sr-only"
  const stepped = run.length > 1
  const ready = graph !== undefined
  const exports = [
    [
      "Copy embed",
      stepped ? "html, with your steps" : "html",
      height !== undefined,
      () =>
        graph &&
        height !== undefined &&
        copied(
          embedSnippet(graph.definitionJson, sent, height, input, preset),
          "Embed copied",
          "Paste it into any page."
        )
    ],
    ["SVG image", ".svg", run.length > 0, () => void exportSvg(false)],
    ["Animated SVG", stepped ? ".svg" : "send an event first", stepped, () => void exportSvg(true)]
  ] as const
  const more = [
    ["Open a file", "", true, () => fileInput.current?.click()],
    ["Copy share link", "", ready, share],
    ["Save the code", ".ts", true, () => void saveFile(drawn?.code ?? text, `${graph?.id ?? "machine"}.ts`, "ts")],
    [
      "Save as MachineJSON",
      ".json",
      ready,
      () => graph && void saveFile(graph.definitionJson, `${graph.id}.machine.json`, "json")
    ],
    ["Copy as a test", stepped ? "vitest" : "send an event first", stepped, copyTest]
  ] as const
  const items = (list: typeof exports | typeof more) =>
    list.map(([what, kind, enabled, act]) => (
      <DropdownMenuItem key={what} disabled={!enabled} onSelect={act}>
        {what} <span className="ml-auto text-xs text-muted-foreground">{kind}</span>
      </DropdownMenuItem>
    ))

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex min-h-12 shrink-0 items-center gap-1 border-b px-3 text-sm">
        <a
          href="/"
          aria-label="Autovisualizer home"
          className="mr-2 flex size-8 shrink-0 items-center justify-center max-[22rem]:hidden"
        >
          <img src="/favicon.svg" alt="" className="size-5" />
        </a>
        {drawn !== undefined && drawn.machines.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Machine: ${graph?.id}`}
                className="min-w-0 shrink font-semibold"
              >
                <span className="truncate">{graph?.id}</span> <ChevronDownIcon className="opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {drawn.machines.map((machine, at) => (
                <DropdownMenuItem
                  key={`${at}:${machine.id}`}
                  onSelect={() => setDrawn({ ...drawn, key: drawn.key + 1, at, events: [] })}
                >
                  {machine.id}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <h1 className="truncate font-semibold">{graph?.id ?? "Playground"}</h1>
        )}
        {graph !== undefined && (
          <p
            role="status"
            aria-label="Graph summary"
            className="ml-2 min-w-0 truncate font-mono text-xs text-muted-foreground max-lg:sr-only"
          >
            <span className="sr-only">machine: {graph.id} · </span>
            {summaryOf(graph)}
          </p>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button size="sm" variant={open ? "secondary" : "ghost"} aria-expanded={open} onClick={() => setOpen(!open)}>
            <ClipboardPasteIcon /> <span className={label}>Paste</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" disabled={!ready}>
                <DownloadIcon /> <span className={label}>Export</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              {items(exports)}
            </DropdownMenuContent>
          </DropdownMenu>
          <Popover>
            <PopoverTrigger asChild>
              <Button size="sm" variant="ghost">
                <PlugIcon /> <span className={label}>Connect</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              aria-label="Connect an assistant"
              collisionPadding={8}
              className="max-h-(--radix-popover-content-available-height) w-[min(30rem,var(--radix-popover-content-available-width))] overflow-y-auto"
            >
              <Connect />
            </PopoverContent>
          </Popover>
          <input
            ref={fileInput}
            type="file"
            aria-label="Open file"
            accept=".ts,.tsx,.js,.mjs,.json,.mmd,.mermaid"
            className="hidden"
            onChange={(event) => {
              void openFile(event.target.files?.[0])
              event.target.value = ""
            }}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label="More">
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              {items(more)}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label="Look">
                <PaletteIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={preset ?? "pine"} onValueChange={setPreset}>
                {Preset.literals.map((name) => (
                  // Stays open, to try one look after another on the chart.
                  <DropdownMenuRadioItem key={name} value={name} onSelect={(event) => event.preventDefault()}>
                    {name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="icon-sm" variant="ghost" aria-label="Toggle theme" onClick={toggleTheme}>
            {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          </Button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1">
        {open && (
          <section aria-label="Code" className="flex w-full shrink-0 flex-col gap-3 border-r p-3 md:w-[min(34rem,45%)]">
            {pending ? (
              <div role="alert" className="text-sm">
                <p className="font-medium">This link contains code</p>
                <p className="mt-1 text-muted-foreground">
                  Someone else wrote it. Read it first: running it executes it in your browser.
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-1 text-sm">
                <span className="mr-1 text-muted-foreground">Examples</span>
                {Object.entries(EXAMPLES).map(([name, code]) => (
                  <Button
                    key={name}
                    size="sm"
                    variant="outline"
                    onClick={() => void replace(code, `Loaded ${name} example`)}
                  >
                    {name}
                  </Button>
                ))}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Close the code"
                  className="ml-auto"
                  onClick={() => setOpen(false)}
                >
                  <XIcon />
                </Button>
              </div>
            )}
            <Textarea
              aria-label="Machine: XState code, MachineJSON or a Mermaid state diagram"
              // Open to paste over. A link's code is there to be read first.
              ref={pending ? undefined : selectAll}
              value={text}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(event) => {
                edits.current += 1
                setText(event.target.value)
                // Typed here, so the reader's own; a link's code is kept once it has been run.
                if (!pending) autosave(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return
                event.preventDefault()
                drawText()
              }}
              className="min-h-0 flex-1 resize-none field-sizing-fixed font-mono text-[13px] leading-5 whitespace-pre"
            />
            <Button className="self-start" onClick={drawText}>
              <PlayIcon /> {pending ? "Run this code" : "Draw"}
            </Button>
          </section>
        )}
        <section aria-label="Statechart" className={open ? "min-w-0 flex-1 max-md:hidden" : "min-w-0 flex-1"}>
          {drawn === undefined ? (
            <p className="p-6 text-sm text-muted-foreground">Nothing drawn yet. Press Paste to add a machine.</p>
          ) : (
            createElement("auto-visualizer", {
              key: drawn.key,
              ref: chart,
              code: drawn.code,
              machine: graph?.id,
              input: drawn.input,
              base: drawn.base,
              theme,
              preset,
              style: { display: "block", height: "100%" }
            })
          )}
        </section>
      </main>
      {/* On a phone, above the Draw button and the chart's controls. */}
      <Toaster theme={theme} position="bottom-right" mobileOffset={{ bottom: 72 }} />
    </div>
  )
}
