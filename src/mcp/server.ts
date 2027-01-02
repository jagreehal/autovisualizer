/**
 * Autovisualizer as an MCP app: a model hands over a machine as data and the reader gets the chart, in the
 * conversation, to click through. The app's own server mounts this at /mcp (see routes/mcp.$.ts); it never listens.
 */
import { MCPServer } from "mcp-use"
import { machineFromJSON } from "xstate"

import { ChartInput, ChartOutput, contract } from "./chart"

import { version } from "../../package.json"
import { describeChart } from "../elements/describe"

import { allStates, toMachineGraph } from "../machine/graph"
import { unreachableStates } from "../machine/reach"
import { carriesCode } from "../machine/json"
import { standInSources } from "../machine/stand-ins"
import { errorMessage } from "../lib/text"

const server = new MCPServer({
  name: "autovisualizer",
  title: "Autovisualizer",
  version,
  description: "Draws state machines, workflows and other processes as diagrams a reader can step through."
})

const read = (definition: (typeof ChartInput.Type)["definition"]) =>
  machineFromJSON(definition, standInSources(definition, undefined))

const refused = (message: string) => ({ isError: true as const, content: [{ type: "text" as const, text: message }] })

server.tool(
  {
    name: "show-statechart",
    title: "Show a statechart",
    description:
      "Draw a state machine, a workflow or any process with steps as an interactive statechart: the reader clicks events to step it, or a state it can reach to go there. Send `definition`, and `base` if you give one, as an XState MachineJSON object: each step is a state, and each outcome an event under `on` that leads to the next. Give `base` to show what changed between two versions, or `walkthrough` for a guided tour. Returns the chart in words too: every state, where each event leads, and any state nothing leads to.",
    inputSchema: contract(ChartInput),
    outputSchema: contract(ChartOutput),
    view: { name: "statechart", description: "An interactive statechart of the machine.", prefersBorder: true },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  async (asked) => {
    const { definition, base } = asked
    // The view steps the machine on the page, so nothing a model sends is ever run.
    if (carriesCode(definition) || (base !== undefined && carriesCode(base)))
      return refused("This definition carries code (@code or @expr). Send the machine as data only.")
    let graph
    try {
      graph = toMachineGraph(read(definition), undefined)
    } catch (cause) {
      return refused(`That isn't a machine XState can read: ${errorMessage(cause)}`)
    }
    try {
      if (base !== undefined) read(base)
    } catch (cause) {
      return refused(`XState can't read \`base\`: ${errorMessage(cause)}`)
    }
    const unreachable = [...unreachableStates(graph)]
    // In words as well as drawn: a host that shows no view, and the model, still have the whole chart.
    const description = describeChart(graph)
    return {
      content: [{ type: "text" as const, text: description }],
      structuredContent: {
        ...asked,
        description,
        id: graph.id,
        // Without the machine itself, as the description counts them.
        states: allStates(graph.root).length - 1,
        transitions: graph.edges.length,
        unreachable
      }
    }
  }
)

export default server
