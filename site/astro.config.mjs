import starlight from "@astrojs/starlight"
import { defineConfig } from "astro/config"

const page = (slug, label) => ({ slug, label })

// The docs in ../docs as a site at /docs, built into the app's public folder so one deployment serves both.
export default defineConfig({
  site: "https://auto-visualizer.vercel.app",
  base: "/docs",
  outDir: "../public/docs",
  trailingSlash: "always",
  integrations: [
    starlight({
      title: "Autovisualizer",
      description: "Draw state machines, workflows and other processes as diagrams people can step through.",
      favicon: "https://auto-visualizer.vercel.app/favicon.svg",
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/jagreehal/autovisualizer" }],
      editLink: { baseUrl: "https://github.com/jagreehal/autovisualizer/edit/main/" },
      head: [
        // The light or dark a reader chose in the app, before the page is painted.
        {
          tag: "script",
          content: `try{localStorage.setItem("starlight-theme",localStorage.getItem("autovisualizer:theme")??"")}catch{}`
        },
        { tag: "script", attrs: { type: "module", src: "/embed/embed.js" } }
      ],
      customCss: ["@fontsource-variable/geist", "@fontsource-variable/geist-mono", "./src/site.css"],
      components: { SiteTitle: "./src/components/SiteTitle.astro", ThemeSelect: "./src/components/Look.astro" },
      sidebar: [
        { label: "Start", items: [page("index", "Find your way"), page("quick-start", "Quick start"), page("playground", "The playground")] },
        {
          label: "Put a chart somewhere",
          items: [
            page("embed", "On a web page"),
            page("docs-sites", "In a docs site"),
            page("readme-and-prs", "In a README or pull request"),
            page("theming", "Theming")
          ]
        },
        { label: "Check work together", items: [page("action", "Pull request reviews"), page("agents", "Agents and assistants")] },
        { label: "Look it up", items: [
            page("reference", "Reference"),
            page("accessibility", "Accessibility"),
            page("security", "Security")
          ] }
      ]
    })
  ]
})
