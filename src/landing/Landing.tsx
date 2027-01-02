import { useNavigate } from "@tanstack/react-router"
import { CheckIcon, CopyIcon, MoonIcon, SunIcon } from "lucide-react"
import { createElement, useEffect, useRef, useState } from "react"

import { cn } from "@/lib/utils"

import { PRESETS, SIGNUP, SIGNUP_BEFORE, SIGNUP_STORY } from "./machines"

const REPOSITORY = "https://github.com/jagreehal/autovisualizer"
const DOCS = `${REPOSITORY}/blob/main/docs/README.md`
const THEME_KEY = "autovisualizer:theme"
/** Links that carry code or a session: they open in the playground, wherever they point. */
const SHARED = ["#code=", "#s1="]

type Scheme = "light" | "dark"

/** The scheme the editor keeps too: on `<html class="dark">` and in localStorage. Dark until the page is read. */
function useScheme() {
  // The document's script (routes/__root.tsx) has set the scheme on <html> before anything painted: start from it.
  const [scheme, setScheme] = useState<Scheme>("dark")
  useEffect(() => {
    if (!document.documentElement.classList.contains("dark")) setScheme("light")
  }, [])
  const flip = () => {
    const next = scheme === "dark" ? "light" : "dark"
    localStorage.setItem(THEME_KEY, next)
    document.documentElement.classList.toggle("dark", next === "dark")
    setScheme(next)
  }
  return [scheme, flip] as const
}

interface ChartProps {
  readonly id: string
  readonly scheme: Scheme
  readonly height: number
  readonly definition: typeof SIGNUP | typeof SIGNUP_BEFORE
  readonly preset?: string
  readonly base?: typeof SIGNUP_BEFORE
  readonly walkthrough?: typeof SIGNUP_STORY
  readonly caption?: string
}

/**
 * The embed itself, as any page would write it: this site runs on the component it describes. Drawn once the page
 * is in the browser, where the component lives; until then its place is held.
 */
function Chart({ id, scheme, height, definition, preset, base, walkthrough, caption }: ChartProps) {
  const [ready, setReady] = useState(false)
  const chart = useRef<HTMLElement>(null)
  useEffect(() => setReady(true), [])
  // Written as attributes, the way a page writes them in HTML.
  useEffect(() => {
    const element = chart.current
    if (element === null) return
    const attributes = {
      theme: scheme,
      preset,
      caption,
      base: base === undefined ? undefined : JSON.stringify(base),
      walkthrough: walkthrough === undefined ? undefined : JSON.stringify(walkthrough)
    }
    for (const [name, value] of Object.entries(attributes))
      if (value === undefined) element.removeAttribute(name)
      else element.setAttribute(name, value)
  }, [ready, id, scheme, preset, caption, base, walkthrough])
  const frame = "overflow-hidden rounded-xl border border-sc-edge/60"
  if (!ready) return <div className={frame} style={{ height }} />
  return (
    <>
      {createElement(
        "auto-visualizer",
        { id, ref: chart, style: { display: "block", height }, class: frame },
        <script type="application/json" dangerouslySetInnerHTML={{ __html: JSON.stringify(definition) }} />
      )}
    </>
  )
}

function Snippet({ code, label }: { readonly code: string; readonly label: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () =>
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  return (
    <div className="relative max-w-3xl rounded-xl border bg-card">
      <pre className="p-4 pr-12 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-card-foreground">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        aria-label={copied ? "Copied" : `Copy ${label}`}
        onClick={copy}
        className="absolute top-2.5 right-2.5 flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
      </button>
    </div>
  )
}

interface PlaceProps {
  readonly title: string
  readonly lead: string
  readonly children: React.ReactNode
}

function Place({ title, lead, children }: PlaceProps) {
  return (
    <section className="border-t py-14">
      <h2 className="text-2xl font-semibold tracking-tight text-balance">{title}</h2>
      <p className="mt-3 max-w-2xl leading-relaxed text-pretty text-muted-foreground">{lead}</p>
      <div className="mt-7 flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  )
}

const EMBED = `<script type="module" src="https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js"></script>

<auto-visualizer src="/machines/signup.machine.json"
  walkthrough='[{"event":"SUBMIT","note":"create the account"}]'>
</auto-visualizer>`

const ACTION = `- uses: jagreehal/autovisualizer@v0.14.0
  with:
    path: src/machines
    fail-on-regression: true`

const FOLLOW = `const chart = document.querySelector("auto-visualizer")
chart.follow(actor) // shows where the actor is; clicks go to it`

const CHECK = `const weak = chart.checkContrast()
// [{ kind: "line", foreground: "#d9dedc", ratio: 1.3, required: 3 }]`

const link = "font-medium text-foreground underline decoration-sc-active decoration-2 underline-offset-4"

export function Landing() {
  const [scheme, flip] = useScheme()
  const [preset, setPreset] = useState<(typeof PRESETS)[number]>("pine")

  // Links that carry code were made when the editor lived here: take them to it. By the router, since a page load here
  // would cut off the charts' own imports.
  const navigate = useNavigate()
  useEffect(() => {
    const { hash } = location
    if (SHARED.some((prefix) => hash.startsWith(prefix)))
      void navigate({ to: "/play", hash: hash.slice(1), replace: true })
  }, [navigate])

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center gap-x-5 px-5 text-sm">
        <a href="/" className="flex items-center gap-2 font-semibold">
          <img src="/favicon.svg" alt="" className="size-5 max-[22rem]:hidden" />
          Autovisualizer
        </a>
        <nav aria-label="Site" className="ml-auto flex flex-wrap items-center gap-x-3 text-muted-foreground sm:gap-5">
          <a href="/play" className="hover:text-foreground">
            Playground
          </a>
          <a href={DOCS} className="hover:text-foreground">
            Docs
          </a>
          {/* The footer has it too, where a phone has no room for it here. */}
          <a href={REPOSITORY} className="hover:text-foreground max-sm:hidden">
            GitHub
          </a>
          <button
            type="button"
            aria-label={scheme === "dark" ? "Use the light theme" : "Use the dark theme"}
            onClick={flip}
            className="flex size-8 items-center justify-center rounded-md hover:bg-accent hover:text-foreground"
          >
            {scheme === "dark" ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
          </button>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-5">
        <section className="py-12 md:py-16">
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance md:text-5xl">
            Your state machine is already a diagram. Let people step through it.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-pretty text-muted-foreground">
            Autovisualizer draws XState v6 machines from the code you have, and puts the chart where the work happens:
            in your docs, in every pull request, in a conversation, and over a machine that is running.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="/play"
              className="flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Paste a machine
            </a>
            <a
              href={DOCS}
              className="flex h-10 items-center rounded-lg border px-5 text-sm font-medium hover:bg-accent"
            >
              Read the docs
            </a>
          </div>
          <div className="mt-10">
            <Chart
              id="signup"
              scheme={scheme}
              height={440}
              definition={SIGNUP}
              walkthrough={SIGNUP_STORY}
              caption="A signup flow. Press play, or click an event."
            />
            <p className="mt-3 text-sm text-muted-foreground">
              This is the component, not a picture of it. Click an event to send it, click a state to be taken there, or
              use Tab and the arrow keys.
            </p>
          </div>
        </section>

        <Place
          title="In your docs"
          lead="One script tag, then a tag per chart. Give it a machine as code or as data, and a walkthrough if you want to tell its story. Readers send events and watch it move. It exports the same walkthrough as an animated SVG for a README."
        >
          <Snippet code={EMBED} label="the embed" />
        </Place>

        <Place
          title="In every pull request"
          lead="A GitHub Action comments on each pull request that touches a machine with what changed: added states and transitions, removed ones, and a warning when a state can no longer be reached. This chart is that review, for the signup flow above."
        >
          <Chart id="review" scheme={scheme} height={420} definition={SIGNUP} base={SIGNUP_BEFORE} />
          <Snippet code={ACTION} label="the workflow step" />
        </Place>

        <Place
          title="Over a machine that is running"
          lead="Hand a chart an actor and it follows it: the chart shows where the actor is and moves when it moves, and an event a reader clicks goes to the actor. For a machine on a server, give the chart each snapshot as it arrives."
        >
          <Snippet code={FOLLOW} label="the call" />
        </Place>

        <Place
          title="In a conversation, and for agents"
          lead="The app is an MCP server: a model hands it a machine and the chart is drawn in the conversation, where the reader steps through it. On a page, a chart with the tools attribute offers itself to the browser's agent through WebMCP, to read and to step."
        >
          <Snippet code="https://auto-visualizer.vercel.app/mcp" label="the MCP address" />
        </Place>

        <Place
          title="Yours to theme, and checked"
          lead="Nine looks by name, each in light and dark, and every colour, corner and line weight is a CSS custom property over them. Every preset holds text to 4.5:1 and lines to 3:1, and a chart will tell you where a theme of your own falls short."
        >
          <div role="group" aria-label="Preset" className="flex flex-wrap gap-1.5">
            {PRESETS.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={preset === name}
                onClick={() => setPreset(name)}
                className={cn(
                  "h-8 rounded-md border px-3 font-mono text-[13px]",
                  preset === name ? "border-foreground bg-foreground text-background" : "hover:bg-accent"
                )}
              >
                {name}
              </button>
            ))}
          </div>
          <Chart id="themed" scheme={scheme} height={400} definition={SIGNUP} preset={preset} />
          <Snippet code={`<auto-visualizer preset="${preset}" …></auto-visualizer>`} label="the tag" />
          <Snippet code={CHECK} label="the check" />
        </Place>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-8 text-sm text-muted-foreground">
          <p>
            Autovisualizer is an independent, open-source project under Apache-2.0. It is not affiliated with or
            endorsed by Stately. XState is Stately's work, and{" "}
            <a href="https://stately.ai" className={link}>
              Stately Studio
            </a>{" "}
            is where to design machines visually.
          </p>
          <p>
            <a href={REPOSITORY} className={link}>
              Source on GitHub
            </a>
          </p>
        </div>
      </footer>
    </div>
  )
}
