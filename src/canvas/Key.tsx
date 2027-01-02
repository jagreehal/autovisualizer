/**
 * The key: what each mark on this chart means, for readers who don't know statechart notation.
 * It lists only the marks the chart draws.
 */
import {
  ArrowRightIcon,
  LogInIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleXIcon,
  ClockIcon,
  EllipsisIcon,
  InfoIcon,
  WorkflowIcon
} from "lucide-react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { pathsOf } from "@/machine/graph"

import { branchName, isGuardCut } from "./geometry"
import { marksOn } from "./marks"

import type { KeyProps, Mark } from "./marks"

const box = "flex h-5 w-8 items-center justify-center rounded-[5px] border-[1.5px]"
const line = "w-8 border-t-[1.5px] border-sc-edge"

const MARKS = {
  active: {
    mark: <span className={`${box} border-[3px] border-sc-active bg-sc-active-fill`} />,
    means: "Where the machine is now"
  },
  sendable: {
    mark: <span className="h-5 w-8 rounded-(--sc-event-radius) bg-sc-active" />,
    means: "An event you can send: click it"
  },
  initial: {
    mark: (
      <span className="flex w-8 items-center text-sc-edge">
        <span className="size-2 rounded-full bg-current" />
        <span className="flex-1 border-t-[1.5px] border-current" />
      </span>
    ),
    means: "Where the machine, or a group of states, starts"
  },
  final: {
    mark: (
      <span className={`${box} border-sc-final-border bg-sc-final-fill text-sc-final-fg`}>
        <CircleDotIcon className="size-3" strokeWidth={2.5} />
      </span>
    ),
    means: "A final state: the machine is done"
  },
  errorFinal: {
    mark: (
      <span className={`${box} border-sc-error-final-border bg-sc-error-final-fill text-sc-error-final-fg`}>
        <CircleXIcon className="size-3" strokeWidth={2.5} />
      </span>
    ),
    means: "A final state tagged as an error"
  },
  parallel: {
    mark: <span className={`${box} border-dashed border-sc-parent-border bg-sc-parent`} />,
    means: "Regions that are active at the same time"
  },
  action: {
    mark: <LogInIcon className="size-4 text-sc-node-fg" />,
    means: "What a state runs as the machine enters it (entry) or leaves it (exit)"
  },
  guard: {
    mark: <span className="font-mono text-[11px] tracking-tighter whitespace-nowrap">[n &gt; 2]</span>,
    means: "The condition a transition is taken under"
  },
  invoke: {
    mark: <WorkflowIcon className="size-4 text-sc-node-fg" />,
    means: "Runs an actor while the machine is in this state"
  },
  branch: {
    mark: (
      <span className="relative flex size-[18px] items-center justify-center text-sc-pill-fg">
        <span className="absolute inset-[2px] rotate-45 rounded-[3px] bg-current" />
        <span className="relative text-[10px] font-bold text-sc-pill">1</span>
      </span>
    ),
    means: "Which of an event's choices this is"
  },
  inferred: {
    mark: <span className={`${line} border-dashed`} />,
    means: "A target read from the code of a transition function"
  },
  always: { mark: <span className="text-xs font-semibold italic">always</span>, means: "Taken without an event" },
  after: { mark: <ClockIcon className="size-4" strokeWidth={2.5} />, means: "Fires after a delay" },
  done: {
    mark: <CircleCheckIcon className="size-4" strokeWidth={2.5} />,
    means: "An invoked actor finished"
  },
  error: { mark: <CircleXIcon className="size-4" strokeWidth={2.5} />, means: "An invoked actor failed" },
  unreachable: {
    mark: <span className={`${box} border-sc-warn-border bg-sc-warn-fill`} />,
    means: "Unreachable: nothing transitions here"
  },
  unused: { mark: <span className={`${line} border-dotted`} />, means: "A transition nothing took" },
  details: {
    mark: (
      <span className="flex h-4 w-5 items-center justify-center rounded-full bg-sc-node-fg text-sc-node">
        <EllipsisIcon className="size-3.5" strokeWidth={3} />
      </span>
    ),
    means: "More about a state: point at it or choose it"
  },
  added: { mark: <span className={`${box} border-sc-added bg-sc-added/18`} />, means: "Added in this change" },
  removed: {
    mark: <span className={`${box} border-dashed border-sc-removed bg-sc-removed/18 opacity-85`} />,
    means: "Removed in this change"
  }
} satisfies Record<Mark, { readonly mark: React.ReactNode; readonly means: string }>

/** The conditions the labels cut short. Hovering a label gives them too, where there is a pointer to hover with. */
function Conditions({ graph, changes }: KeyProps) {
  const cut = graph.edges.filter(isGuardCut)
  if (cut.length === 0) return null
  const { paths } = pathsOf(graph.root)
  return (
    <>
      <p className="mt-4 mb-2 text-xs font-medium text-muted-foreground">Conditions in full</p>
      <dl className="flex flex-col gap-2 text-sm wrap-anywhere">
        {cut.map((edge) => (
          <div key={edge.id}>
            <dt className="flex flex-wrap items-center gap-x-1.5">
              <span className="font-semibold">{branchName(edge)}</span>
              {paths.get(edge.source) ?? edge.source}
              <ArrowRightIcon aria-label="to" className="size-3 shrink-0" />
              {paths.get(edge.target) ?? edge.target}
              {changes.has(edge.id) && <span className="text-xs text-muted-foreground">({changes.get(edge.id)})</span>}
            </dt>
            <dd className="font-mono text-xs whitespace-break-spaces text-muted-foreground">{edge.guard}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

export function Key({ className, ...chart }: KeyProps & { readonly className: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Key: what the chart shows" className={className}>
          <InfoIcon className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="max-h-(--radix-popover-content-available-height) max-w-(--radix-popover-content-available-width) w-72 overflow-auto border-[var(--autoviz-border,var(--sc-edge))]"
      >
        <p className="mb-2 text-xs font-medium text-muted-foreground">Key</p>
        <ul className="flex flex-col gap-2 text-sm">
          {marksOn(chart).map((mark) => (
            <li key={mark} className="flex items-center gap-3">
              <span aria-hidden className="flex w-9 shrink-0 justify-center">
                {MARKS[mark].mark}
              </span>
              {MARKS[mark].means}
            </li>
          ))}
        </ul>
        <Conditions {...chart} />
      </PopoverContent>
    </Popover>
  )
}
