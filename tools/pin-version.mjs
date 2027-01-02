// Writes the package's version into every snippet a reader copies: the CDN script tag and the action's `uses:` line.
// Run by `pnpm version-packages`, so a release's docs name that release.
import { readdir, readFile, writeFile } from "node:fs/promises"

const { version } = JSON.parse(await readFile("package.json", "utf8"))
const FILES = [
  "README.md",
  ...(await readdir("docs")).filter((name) => name.endsWith(".md")).map((name) => `docs/${name}`),
  "skills/embed-statechart/SKILL.md",
  "skills/statechart-review/SKILL.md",
  "src/landing/Landing.tsx",
  "src/app/embed.ts"
]

for (const file of FILES) {
  const before = await readFile(file, "utf8")
  const after = before
    .replaceAll(/(cdn\.jsdelivr\.net\/npm\/autovisualizer)(@[\w.-]+)?(?=\/)/g, `$1@${version}`)
    .replaceAll(/(jagreehal\/autovisualizer)@(main|v\d+\.\d+\.\d+)/g, `$1@v${version}`)
  if (after !== before) await writeFile(file, after)
}
