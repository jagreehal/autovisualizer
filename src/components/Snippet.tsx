import { CheckIcon, CopyIcon } from "lucide-react"
import { useEffect, useState } from "react"

const SAID = { copied: "Copied", refused: "Your browser didn't allow copying. Select the text instead." } as const

/** Something to copy. `label` names it, after "Copy". */
export function Snippet({ code, label }: { readonly code: string; readonly label: string }) {
  const [result, setResult] = useState<keyof typeof SAID>()
  useEffect(() => {
    if (result !== "copied") return
    const timer = setTimeout(() => setResult(undefined), 1600)
    return () => clearTimeout(timer)
  }, [result])
  const copy = async () => {
    try {
      // Throws on a page served without HTTPS too, which has no clipboard.
      await navigator.clipboard.writeText(code)
      setResult("copied")
    } catch {
      setResult("refused")
    }
  }
  return (
    <div className="relative max-w-3xl rounded-xl border bg-card">
      <pre className="p-4 pr-12 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-card-foreground">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        aria-label={`Copy ${label}`}
        onClick={() => void copy()}
        className="absolute top-2.5 right-2.5 flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        {result === "copied" ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
      </button>
      <p role="status" className={result === "refused" ? "px-4 pb-3 text-sm text-muted-foreground" : "sr-only"}>
        {result && SAID[result]}
      </p>
    </div>
  )
}
