import { PropRow } from "@/components/mdx/props-table";

export const constellationMapProps: PropRow[] = [
  { name: "data", type: "MapData", required: true, description: "The root, its hubs and their leaves, plus optional cross links." },
  { name: "height", type: "number | string", default: "\"clamp(520px, 70vh, 820px)\"", description: "Height of the radial map. Numbers are px. For a percentage, also give the wrapper a height via className (e.g. \"h-full\")." },
  { name: "padding", type: "number", default: "48", description: "Minimum space between any label and the container edge, in px. Nothing is ever placed or drifts into it." },
  { name: "accentColor", type: "string", default: "ink", description: "Colour of the default root icon, “new” badges and focus rings. Monochrome (the ink colour) unless you set it." },
  { name: "breathe", type: "boolean", default: "true", description: "Slow organic drift around each node's home position, plus a gentle whole-graph breath." },
  { name: "breatheIntensity", type: "number", default: "1", description: "Multiplies the drift amplitudes (root 2px, hubs 5px, leaves 8px)." },
  { name: "parallax", type: "boolean", default: "false", description: "Shift the whole map up to 6px away from the mouse cursor." },
  { name: "draggable", type: "boolean", default: "true", description: "Let people drag any node, the root included. Dragging a hub brings its leaves along." },
  { name: "dragMode", type: "\"stay\" | \"spring\"", default: "\"stay\"", description: "stay: a dropped node keeps its new position (remembered across resizes) and the rest makes room. spring: it springs back home." },
  { name: "showCrossLinks", type: "boolean", default: "true", description: "Draw the extra lines from data.links." },
  { name: "seed", type: "number", default: "7", description: "Seed for the layout jitter and drift phases. Change it to get a different arrangement." },
  { name: "mobileFallback", type: "\"tree\" | \"scale\" | \"none\"", default: "\"tree\"", description: "Below 600px wide: a vertical accordion tree, the radial map scaled down, or the radial map as-is." },
  { name: "renderPopover", type: "(node: MapHub | MapLeaf) => ReactNode", description: "Replace the popover content (and the inline details in the tree fallback)." },
  { name: "onNodeClick", type: "(node: MapHub | MapLeaf) => void", description: "Called when a hub or leaf is clicked or its “Learn more” link is followed." },
  { name: "className", type: "string", description: "Classes for the outer wrapper — also where you override the theme variables." },
  { name: "aria-label", type: "string", default: "\"<root label> map\"", description: "Accessible name of the map." },
];

export const mapHubProps: PropRow[] = [
  { name: "id", type: "string", required: true, description: "Unique across the whole map (used by links)." },
  { name: "label", type: "string", required: true, description: "Shown as a mono chip." },
  { name: "leaves", type: "MapLeaf[]", required: true, description: "2–6 work best." },
  { name: "description", type: "string", description: "Popover text." },
  { name: "href", type: "string", description: "Renders the hub as a link and adds “Learn more” to the popover." },
  { name: "angle", type: "number", description: "Manual placement in degrees (0 = right, clockwise). By default hubs are spread evenly, starting at -100°." },
];

export const mapLeafProps: PropRow[] = [
  { name: "id", type: "string", required: true, description: "Unique across the whole map." },
  { name: "label", type: "string", required: true, description: "Shown as a small grey mono chip." },
  { name: "description", type: "string", description: "Popover text." },
  { name: "href", type: "string", description: "Renders the leaf as a link and adds “Learn more” to the popover." },
  { name: "badge", type: "\"new\" | \"beta\" | \"pro\"", description: "Small pill after the label." },
];
