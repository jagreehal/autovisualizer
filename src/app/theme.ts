import { Schema } from "effect"
import { useEffect, useState } from "react"

import { Preset } from "../mcp/chart"

export type Theme = "light" | "dark"

const KEY = "autovisualizer:theme"

const stored = (): Theme =>
  localStorage.getItem(KEY) === "light" ||
  (!localStorage.getItem(KEY) && matchMedia("(prefers-color-scheme: light)").matches)
    ? "light"
    : "dark"

/** Theme lives on `<html class="dark">`, and in localStorage once a reader picks one. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(stored)
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark"
    setTheme(next)
    localStorage.setItem(KEY, next)
  }
  return [theme, toggle] as const
}

const LOOK_KEY = "autovisualizer:look"
const isLook = Schema.is(Preset)

/** The chart's look: a link's own, or the one last chosen in this browser. Undefined is the default. */
export function useLook(linked: typeof Preset.Type | undefined) {
  const [look, setLook] = useState(() => {
    const kept = linked ?? localStorage.getItem(LOOK_KEY)
    return isLook(kept) && kept !== "pine" ? kept : undefined
  })
  const choose = (name: string) => {
    if (!isLook(name)) return
    setLook(name === "pine" ? undefined : name)
    localStorage.setItem(LOOK_KEY, name)
  }
  return [look, choose] as const
}
