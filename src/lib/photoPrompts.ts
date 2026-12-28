/** The instructions for each kind of AI photo. The admin can also copy them into another AI app. */
import type { PhotoKind } from "@/lib/aiPhotos";
import type { Wearer } from "@/lib/tryon";

/** Colours that don't occur in clothes or skin. Greenish clothes are photographed on magenta instead. */
export const BACKDROPS = {
  green: { name: "pure bright green (#00FF00)", rgb: { r: 0, g: 255, b: 0 } },
  magenta: { name: "pure bright magenta (#FF00FF)", rgb: { r: 255, g: 0, b: 255 } },
};
export type Backdrop = keyof typeof BACKDROPS;

export const backdropFor = (color: string): Backdrop =>
  /green|teal|mint|olive|turquoise|aqua|lime|khaki|sea/i.test(color) ? "magenta" : "green";

const KEEP_GARMENT = "Copy the garment exactly from the GARMENT photos: cut, length, texture, pattern, stitching, buttons, pockets and logo. Ignore any people, hangers and backgrounds in those photos.";

export const cleanColor = (color: string) => color.replace(/[^\p{L}\p{N} /-]/gu, "");

export function photoPrompt(kind: PhotoKind, wearer: Wearer | null, color: string): string {
  const name = cleanColor(color);
  const recolour = name ? `Its colour is "${name}"; if the photos show another colour, recolour only the garment.` : "";
  const plain = `BACKGROUND: one flat, even ${BACKDROPS[backdropFor(name)].name} backdrop from edge to edge, with no floor, shadow, gradient or reflection. None of that colour on the subject.`;
  const dress = [
    `Dress the ${wearer === "man" ? "man" : "woman"} from the MODEL photo, an adult, in the garment from the GARMENT photos.`,
    "Keep the same person: face, hair, skin tone and body shape exactly as in the MODEL photo.",
    KEEP_GARMENT, recolour,
    "If the garment covers only part of the body, keep the model's other clothes. Modest, everyday styling.",
  ];
  const lines = {
    rail: [
      "Make one photorealistic product photo of the garment in the GARMENT photos, alone, with no person, mannequin or hanger.",
      "Show it from the front, hanging straight as if from a clothes rail, complete and centred, with empty space on every side.",
      KEEP_GARMENT, recolour, plain, "No text. Return exactly one image.",
    ],
    worn: [
      "Edit the MODEL photo. Change only the clothes.", ...dress,
      "Keep the pose, the camera, and the size and position of the person exactly the same, from the top of the head to the shoes.",
      plain, "No text. Return exactly one image.",
    ],
    card: [
      "Make one photorealistic fashion photograph for an online clothes shop.", ...dress,
      "BACKGROUND: use the SHOWROOM image itself, unchanged: the same window, building, sky and floor. Add no furniture, plants or people.",
      "POSE: a professional catalogue model, standing upright and relaxed, facing the camera, arms not hiding the garment.",
      "FRAMING: full body from the top of the head to the shoes, centred, filling about 88% of the height. Match the showroom's soft evening light and add a natural shadow on the floor.",
      "No text or graphics. Return exactly one image.",
    ],
  }[kind];
  return lines.filter(Boolean).join(" ");
}

/** The same instructions for an app where the pictures are attached by hand. */
export function promptToCopy(kind: PhotoKind, wearer: Wearer | null, color: string): string {
  const attached = { card: "first the MODEL, then the SHOWROOM, then the GARMENT", worn: "first the MODEL, then the GARMENT", rail: "the GARMENT" }[kind];
  const shape = { card: "4:5", worn: "2:3", rail: "3:4" }[kind];
  return `I attached these pictures: ${attached}. ${photoPrompt(kind, wearer, color)} Picture shape: portrait ${shape}.`;
}
