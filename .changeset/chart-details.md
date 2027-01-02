---
"autovisualizer": minor
---

Charts show what your page knows about a run, and follow one finger on a phone.

- `details` lists names and values in a table under the chart, such as a customer or a trace id with its link. `stateDetails` lists them for one state, in a box that opens when a reader points at it, tabs to it or taps it. A value can be a link, and can have a copy button. Set either again as a live run changes. The `show-statechart` tool takes both.
- On a touch screen, one finger pans a chart sideways, and a pinch works from anywhere on it.
- Page CSS styles the chart's parts with `auto-visualizer ::part(details)`, with a space after the tag's name.
