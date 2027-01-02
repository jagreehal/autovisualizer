/** The look and the theme a reader chose, here or in the playground. With no look chosen, a chart picks its own. */
const LOOK = "autovisualizer:look"
const THEME = "autovisualizer:theme"
const root = document.documentElement

const wear = (look: string) => {
  for (const chart of document.querySelectorAll("auto-visualizer:not([data-own-look])")) {
    // Pine is what a chart wears unasked, and leaves it free to answer a reader who wants more contrast.
    if (look === "pine") chart.removeAttribute("preset")
    else chart.setAttribute("preset", look)
  }
  for (const select of document.querySelectorAll<HTMLSelectElement>("[data-look]")) select.value = look
}
// An example that names its preset keeps it.
for (const chart of document.querySelectorAll("auto-visualizer[preset]")) chart.setAttribute("data-own-look", "")
for (const select of document.querySelectorAll<HTMLSelectElement>("[data-look]"))
  select.addEventListener("change", () => {
    localStorage.setItem(LOOK, select.value)
    wear(select.value)
  })
const chosen = localStorage.getItem(LOOK)
if (chosen !== null) wear(chosen)

const light = () => {
  for (const chart of document.querySelectorAll("auto-visualizer"))
    chart.setAttribute("theme", root.dataset.theme ?? "auto")
}
light()
new MutationObserver(light).observe(root, { attributeFilter: ["data-theme"] })
for (const select of document.querySelectorAll<HTMLSelectElement>("starlight-theme-select select"))
  select.addEventListener("change", () => {
    if (select.value === "auto") localStorage.removeItem(THEME)
    else localStorage.setItem(THEME, select.value)
  })

// A table wider than the page scrolls from the keyboard too.
for (const table of document.querySelectorAll("table")) if (table.scrollWidth > table.clientWidth) table.tabIndex = 0

/** The map's current step, as a link to its page. */
const map = document.querySelector<HTMLElement>("#map")
const next = document.querySelector<HTMLElement>(".docs-map-next")
if (map !== null && next !== null) {
  const ask = next.textContent
  map.addEventListener("chart-change", (event) => {
    if (!(event instanceof CustomEvent)) return
    const step = String(event.detail.active.at(-1)).split(".").at(-1)
    const page = document.querySelector<HTMLAnchorElement>(`nav.sidebar a[href="/docs/${step}/"]`)
    if (page === null) return next.replaceChildren(ask)
    const link = document.createElement("a")
    link.href = page.href
    link.textContent = `Read: ${page.textContent.trim()}`
    next.replaceChildren(link)
  })
}
