import { PropRow } from "@/components/mdx/props-table";

export const mediaSphereProps: PropRow[] = [
  { name: "items", type: "SphereItem[]", required: true, description: "Images and videos to show. The first items are placed nearest the centre of view." },
  { name: "radius", type: "number", default: "900", description: "Sphere radius in px for a 1000px-wide stage. It scales with the stage width, from ×0.5 to ×1.6." },
  { name: "perspective", type: "number", default: "900", description: "CSS perspective in px, scaled like radius. Keep it equal to radius so the centre card shows at its natural size." },
  { name: "rings", type: "number[]", default: "[-19.5, -6.5, 6.5, 19.5]", description: "Latitudes of the card rows in degrees. Negative is above the horizon. Rows closer together means more rows in view." },
  { name: "spacing", type: "number", default: "24", description: "Arc distance between neighbouring cards in a ring, in degrees. Widened automatically if the layout would exceed 60 cards." },
  { name: "cardWidth", type: "number | string", default: "\"clamp(140px, 22cqw, 320px)\"", description: "Card width. Numbers are px; strings can use cqw (percent of the stage width)." },
  { name: "initialYaw", type: "number", default: "0", description: "Starting horizontal angle in degrees." },
  { name: "autoRotate", type: "boolean", default: "true", description: "Slow idle drift. Pauses on hover and drag and resumes 2s after the last interaction." },
  { name: "autoRotateSpeed", type: "number", default: "2", description: "Idle drift in degrees per second." },
  { name: "dragSensitivity", type: "number", default: "0.15", description: "Degrees of rotation per dragged pixel." },
  { name: "friction", type: "number", default: "0.94", description: "Velocity multiplier per 60fps frame after release. Lower stops sooner." },
  { name: "maxPitch", type: "number", default: "0", description: "How far up or down the camera can look, in degrees. 0 keeps the rotation horizontal-only; set e.g. 25 to allow tilting. Yaw is unlimited." },
  { name: "maxBlur", type: "number", default: "8", description: "Blur in px at the edges of the view (capped at 3 with reduced motion)." },
  { name: "minOpacity", type: "number", default: "0.25", description: "Opacity of cards at the edges of the view." },
  { name: "fill", type: "boolean", default: "true", description: "Repeat items so every slot is filled. When false, only items.length cards are placed, clustered around the initial view." },
  { name: "lockScroll", type: "boolean", default: "false", description: "Use touch-action: none so the page never scrolls while a finger is on the stage (and touch can tilt when maxPitch > 0). By default vertical swipes scroll the page and horizontal swipes rotate." },
  { name: "wheelRotate", type: "boolean", default: "false", description: "Rotate with the mouse wheel or trackpad. Off by default so the page scroll is never hijacked." },
  { name: "focusOnClick", type: "boolean", default: "true", description: "Smoothly turn a clicked card to the centre." },
  { name: "edgeFade", type: "boolean", default: "true", description: "Fade the stage into the background on all four sides with a CSS mask." },
  { name: "onItemClick", type: "(item: SphereItem, index: number) => void", description: "Called when a card is clicked (never after a drag) or when Enter is pressed on the stage. index is the position in items." },
  { name: "renderItem", type: "(item: SphereItem, index: number) => ReactNode", description: "Replace the default image / video content of a card." },
  { name: "children", type: "ReactNode", description: "Overlay centred above the stage. Pointer events pass through to the sphere except on links, buttons and inputs." },
  { name: "className", type: "string", description: "Classes for the stage. Set the height and background here." },
  { name: "cardClassName", type: "string", description: "Classes for every card (e.g. a different radius or shadow)." },
  { name: "aria-label", type: "string", default: "\"Media gallery\"", description: "Accessible name of the gallery region." },
];

export const sphereItemProps: PropRow[] = [
  { name: "id", type: "string", required: true, description: "Stable unique id." },
  { name: "type", type: "\"image\" | \"video\"", required: true, description: "Videos are muted, looped and only play near the centre." },
  { name: "src", type: "string", required: true, description: "Image or video URL." },
  { name: "alt", type: "string", required: true, description: "Alt text for images, aria-label for videos." },
  { name: "poster", type: "string", description: "Image shown while a video is paused or still loading." },
  { name: "href", type: "string", description: "Renders the card as a link." },
];
