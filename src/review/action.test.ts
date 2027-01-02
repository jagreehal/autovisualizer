import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"

import { expect, it } from "vitest"

it("commits the SVGs that rendered even when another chart failed", () => {
  const action = readFileSync(new URL("../../action.yml", import.meta.url), "utf8")
  const script = action.match(/    - name: Render statecharts\n[\s\S]*?      run: \|\n((?: {8}[^\n]*\n)+)/)?.[1]
  expect(script).toBeDefined()
  const result = spawnSync(
    "bash",
    [
      "--noprofile",
      "--norc",
      "-c",
      `
fixture() {
  echo "wrote docs/checkout.svg"
  echo "::error::another chart failed" >&2
  return 1
}
git() { echo "git $*"; }
CLI=fixture
RENDER=README.md
${script}
`
    ],
    { encoding: "utf8" }
  )
  expect(result.stderr).toContain("another chart failed")
  expect(result.stdout).toContain("git add -- docs/checkout.svg")
  expect(result.stdout).toContain("git push origin HEAD")
  expect(result.status).not.toBe(0)
})
