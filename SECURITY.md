# Security policy

## Reporting a vulnerability

Report it privately. On the repository's **Security** tab, choose **Report a vulnerability**. Please do not open a public issue.

Say what you found, how to reproduce it, and which part it affects: the embed, the playground, the action or the MCP server. A playground share link or a small HTML page that shows the problem helps most.

Fixes are released for the latest version.

## What is in scope

Autovisualizer draws machines, and some machines are code. These are the boundaries it is meant to keep. A way across one of them is a vulnerability.

- **The embed.** A chart runs the machine code its page gives it, inside a Web Worker. A `definition` runs no code when it is only data. One that carries code, as `@code` or `@expr`, runs it in the worker too. Markdown fences run only on a page that opts in.
- **The playground.** A share link carries code. The playground shows that code and does not run it until the reader presses "Run this code".
- **The MCP tool.** `show-statechart` takes data only. It refuses a definition that carries code.
- **The action.** It runs the machine files of the pull request it reviews, as that repository's tests do, and refuses the `pull_request_target` trigger.

A page that puts its own code in its own chart is working as intended. So is a repository whose own machine files run in its own review.

See [docs/security.md](docs/security.md) for Content Security Policy and self-hosting.
