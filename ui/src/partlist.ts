// The ready-sewn parts the Add menu offers (what each does is in parts.ts).

export type PartId = "pocket" | "cardpocket" | "phonepocket" | "loop" | "flap" | "back" | "lining";

export interface PartInfo {
  id: PartId;
  name: string;
  help: string;
  icon: string;
  /** Goes where it is clicked on a piece; the others fit the whole piece. */
  onFace: boolean;
}

export const PARTS: PartInfo[] = [
  { id: "pocket", name: "Pocket", help: "An open pocket, about half as wide as the piece.", icon: "part-pocket", onFace: true },
  { id: "cardpocket", name: "Card pocket", help: "Fits bank cards, with room to slide.", icon: "cardholder", onFace: true },
  { id: "phonepocket", name: "Phone pocket", help: "Fits a large phone.", icon: "part-phone", onFace: true },
  { id: "loop", name: "Handle or loop", help: "A strip sewn down at both ends.", icon: "part-handle", onFace: true },
  { id: "flap", name: "Flap", help: "Sewn along the top edge.", icon: "part-flap", onFace: false },
  { id: "back", name: "Matching back", help: "A mirrored copy, sewn on every side but the top.", icon: "part-back", onFace: false },
  { id: "lining", name: "Lining", help: "A thin layer glued inside, 2 mm in from the edge.", icon: "lining", onFace: false },
];
