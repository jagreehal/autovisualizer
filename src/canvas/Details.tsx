import { Schema } from "effect"
import { CheckIcon, CopyIcon, EllipsisIcon } from "lucide-react"
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react"

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { isString } from "@/machine/json"

import type { Json } from "@/machine/json"

type Values = Readonly<Record<string, Json | undefined>>

/** What a page tells readers, by name. A page can set what it doesn't have yet to undefined, in a value too. */
export type DetailValues = Readonly<Record<string, Json | Values | undefined>>

const isValues = Schema.is(Schema.Record(Schema.String, Schema.UndefinedOr(Schema.Json)))

/** Whether there is anything to list. An attribute's JSON can be null, for a run or a state with nothing to say. */
export const hasDetails = (details: DetailValues | null | undefined): details is DetailValues =>
  Object.values(details ?? {}).some((value) => value !== undefined)

const SPELT_OUT = new Set(["text", "href", "copy"])

/** What a value shows, where it links and what it copies: itself, or as `{ text, href, copy }` spells out. */
function partsOf(
  value: Json | Values
): { readonly text: string; readonly href?: string; readonly copy?: string } | undefined {
  if (isString(value)) return isWebAddress(value) ? { text: value, href: value } : { text: value }
  if (Array.isArray(value) || !isValues(value)) return { text: JSON.stringify(value) }
  const { text, href, copy } = value
  const link = isString(href) && isWebAddress(href) ? href : undefined
  const words = isString(text) && text.trim() !== "" ? text : link
  if (words === undefined || !Object.entries(value).every(([key, part]) => part === undefined || SPELT_OUT.has(key)))
    return undefined
  if (href !== undefined && link === undefined) return undefined
  return {
    text: words,
    ...(link === undefined ? undefined : { href: link }),
    ...(copy === true ? { copy: words } : isString(copy) && copy !== "" ? { copy } : undefined)
  }
}

/** Only the web: a value can be a visitor's own words, and `javascript:` is an address too. */
const isWebAddress = (text: string) => /^https?:\/\//i.test(text) && URL.canParse(text)

function CopyButton({ name, text }: { readonly name: string; readonly text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <button
      type="button"
      aria-label={copied ? `Copied ${name}` : `Copy ${name}`}
      // Where the browser refuses, the tick doesn't show.
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => undefined
        )
      }
      className="-my-1 -mr-2 ml-0.5 inline-flex size-6 items-center justify-center rounded-md align-middle text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sc-active"
    >
      {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
    </button>
  )
}

function Value({ name, value }: { readonly name: string; readonly value: Json | Values }) {
  const parts = partsOf(value)
  if (parts === undefined) return isValues(value) ? <DetailTable details={value} /> : null
  return (
    <>
      {parts.href === undefined ? (
        parts.text
      ) : (
        <a href={parts.href} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          {parts.text}
        </a>
      )}
      {/* A page served without HTTPS has no clipboard. */}
      {parts.copy !== undefined && window.isSecureContext && <CopyButton name={name} text={parts.copy} />}
    </>
  )
}

/** A list that scrolls past its height, with a shadow on the edge that has more beyond it. */
export const scrolls =
  "sc-scroll min-h-0 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sc-active"

/** The details as a sentence, for a reader who hears the state and sees no box. */
export const detailsInWords = (details: DetailValues) =>
  Object.entries(details)
    .flatMap(([name, value]) =>
      value === undefined ? [] : [`${name} ${partsOf(value)?.text ?? JSON.stringify(value)}`]
    )
    .join(", ")

/** Names in one column and values in the next, so a value that changes moves nothing around it. */
export function DetailTable({ details }: { readonly details: DetailValues }) {
  return (
    <dl className="grid grid-cols-[fit-content(45%)_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 text-xs">
      {Object.entries(details).map(
        ([name, value]) =>
          value !== undefined && (
            <Fragment key={name}>
              <dt className="font-sans wrap-anywhere text-muted-foreground">{name}</dt>
              <dd className="font-mono wrap-anywhere text-foreground tabular-nums">
                <Value name={name} value={value} />
              </dd>
            </Fragment>
          )
      )}
    </dl>
  )
}

/** The list in an open box, which Tab goes to from its state. */
export const BOX = '[data-state="open"] > [data-details-box]'

interface StateDetailsProps {
  readonly name: string
  readonly details: DetailValues
  readonly open: boolean
  /** The side of the state its transitions don't leave by, so the box covers none of the way there. */
  readonly side: "right" | "bottom"
  /** Focus went into the box, which keeps it open, or left it. */
  readonly onFocused: (inside: boolean) => void
  readonly onClose: () => void
}

const stop = (event: React.SyntheticEvent) => event.stopPropagation()
const keepFocus = (event: Event) => event.preventDefault()

/** The mark on a state the page has details for, and the box that lists them beside it. */
export function StateDetails({ name, details, open, side, onFocused, onClose }: StateDetailsProps) {
  const anchor = useRef<HTMLSpanElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // An iPhone sends a page no click for a tap on plain text, so this goes by the finger lifting. One that scrolled
  // the page is cancelled instead, and leaves the box open. A press on the state itself chooses it.
  useEffect(() => {
    if (!open) return
    const lifted = (event: PointerEvent) => {
      const path = event.composedPath()
      if (![state(), box.current].some((inside) => inside && path.includes(inside))) onClose()
    }
    window.addEventListener("pointerup", lifted, { capture: true })
    return () => window.removeEventListener("pointerup", lifted, { capture: true })
  })
  const state = () => anchor.current?.closest<HTMLElement>("[data-state-id]")
  // A live run can clear the last detail while a reader is in the box: they go back to its state.
  useLayoutEffect(
    () => () => {
      if (box.current?.matches(":focus-within")) state()?.focus()
    },
    []
  )
  return (
    <Popover open={open} onOpenChange={(next) => !next && onClose()}>
      <PopoverAnchor asChild>
        <span ref={anchor} aria-hidden className="pointer-events-none absolute inset-0" />
      </PopoverAnchor>
      <span
        aria-hidden
        data-details
        className="pointer-events-none absolute -right-2 -bottom-2 z-10 flex h-4 w-5 items-center justify-center rounded-full bg-sc-node-fg text-sc-node ring-2 ring-sc-canvas"
      >
        <EllipsisIcon className="size-3.5" strokeWidth={3} />
      </span>
      {/* React passes what happens in here up to the state, where a click walks the machine and a key moves between states. */}
      <PopoverContent
        part="state-details"
        aria-label={name}
        side={side}
        // Back over the way in: the events a reader can send next stay clear.
        align="end"
        sideOffset={10}
        collisionPadding={8}
        updatePositionStrategy="always"
        onOpenAutoFocus={keepFocus}
        onCloseAutoFocus={keepFocus}
        ref={box}
        onInteractOutside={keepFocus}
        onEscapeKeyDown={() => {
          // Back to the state before it closes, as focus arriving there opens it.
          state()?.focus()
        }}
        onClick={stop}
        onKeyDown={stop}
        onFocus={(event) => {
          event.stopPropagation()
          onFocused(true)
        }}
        onBlur={(event) => {
          event.stopPropagation()
          if (!event.currentTarget.contains(event.relatedTarget)) onFocused(false)
        }}
        className="flex max-h-[min(15rem,var(--radix-popover-content-available-height))] w-auto max-w-[min(20rem,var(--radix-popover-content-available-width))] flex-col overflow-hidden border-[var(--autoviz-border,var(--sc-edge))] p-0 duration-150 motion-reduce:animate-none"
      >
        <p className="px-3 pt-3 pb-2 text-xs font-semibold">{name}</p>
        {/* The name stays as the rest scrolls, and a keyboard scrolls what it can reach. */}
        <div
          tabIndex={0}
          data-details-box
          className={cn(scrolls, "overscroll-contain px-3 pb-3 [--cover:var(--popover)]")}
        >
          <DetailTable details={details} />
        </div>
      </PopoverContent>
    </Popover>
  )
}
