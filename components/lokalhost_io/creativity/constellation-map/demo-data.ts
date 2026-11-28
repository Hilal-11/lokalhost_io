import type { MapData } from "./layout";

/* Demo content only — not part of the registry item. */

export const localhostuiMap: MapData = {
  root: { label: "localhostui", href: "/docs" },
  hubs: [
    {
      id: "ui",
      label: "UI components",
      description: "Copy-paste React components, built on Tailwind and shadcn conventions.",
      href: "/docs",
      leaves: [
        { id: "buttons", label: "Buttons & inputs", description: "Accessible form primitives with every state covered." },
        { id: "cards", label: "Cards & layouts", description: "Bento grids, feature cards and section layouts." },
        { id: "nav", label: "Navigation", description: "Navbars, sidebars, command menus and tabs." },
        { id: "motion", label: "Motion components", description: "Animated text, marquees, 3D galleries and more.", href: "/docs/components/creativity/media-sphere" },
        { id: "data", label: "Data display", description: "Tables, charts, stats and timelines." },
      ],
    },
    {
      id: "ai-ui",
      label: "AI interfaces",
      description: "Micro AI UI: components for building AI products.",
      leaves: [
        { id: "chat", label: "Chat & threads", description: "Message lists, streaming text and markdown rendering.", href: "/docs/components/micro-ai-components/streaming-message" },
        { id: "prompt", label: "Prompt inputs", description: "Composer with attachments, model picker and slash commands.", href: "/docs/components/micro-ai-components/prompt-composer" },
        { id: "agent", label: "Agent status", description: "Tool-call steps, reasoning panels and progress states.", href: "/docs/components/micro-ai-components/agent-plan" },
        { id: "citations", label: "Sources & citations", badge: "new", description: "Inline citations and source cards for RAG apps.", href: "/docs/components/micro-ai-components/citations" },
      ],
    },
    {
      id: "mobile",
      label: "Mobile components",
      description: "React Native + Expo components that match the web set.",
      href: "/mobile",
      leaves: [
        { id: "rn-ui", label: "Expo UI kit", description: "Buttons, sheets, lists and inputs for React Native." },
        { id: "rn-gestures", label: "Gestures & sheets", description: "Swipe actions, bottom sheets and drag interactions." },
        { id: "rn-screens", label: "Ready screens", description: "Auth, onboarding, profile and checkout screens." },
      ],
    },
    {
      id: "skills",
      label: "Skills for AI",
      description: "Agent skills that teach AI coding tools to build with localhostui.",
      leaves: [
        { id: "ui-skill", label: "UI design skill", description: "Design rules, spacing and typography for agents." },
        { id: "mobile-skill", label: "Mobile build skill", description: "Expo patterns so AI writes production-ready RN screens." },
        { id: "ai-app-skill", label: "AI app skill", description: "Patterns for chat, RAG and agent UIs." },
        { id: "prompts", label: "Component prompts", badge: "new", description: "Ready prompts to generate any component." },
      ],
    },
    {
      id: "templates",
      label: "Templates & blocks",
      description: "Full pages and starters from the lokalhost.io marketplace.",
      href: "/templates",
      leaves: [
        { id: "landing", label: "Landing pages", description: "Conversion-focused marketing pages." },
        { id: "dashboards", label: "Dashboards", description: "Admin and SaaS dashboard starters." },
        { id: "saas", label: "SaaS starters", badge: "pro", description: "Auth, billing and Supabase wired up." },
      ],
    },
    {
      id: "ship",
      label: "Ship faster",
      description: "Install in seconds, own the code.",
      leaves: [
        { id: "cli", label: "CLI & registry", description: "Install any component with one shadcn command.", href: "/docs/installation" },
        { id: "themes", label: "Themes & tokens", description: "Swap colours, radius and fonts globally." },
        { id: "docs", label: "Docs & examples", description: "Live previews, props tables and usage notes.", href: "/docs" },
      ],
    },
  ],
  links: [
    ["ui", "ai-ui"],
    ["skills", "mobile"],
    ["templates", "ship"],
  ],
};
