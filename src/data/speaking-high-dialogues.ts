import type { RoleplayDialogue } from "./speaking-junior-dialogues";
import { HIGH_ROLEPLAY_1 } from "./speaking-high-dialogues-1";
import { HIGH_ROLEPLAY_2 } from "./speaking-high-dialogues-2";
import { HIGH_ROLEPLAY_BUSINESS } from "./speaking-high-dialogues-business";

export const HIGH_ROLEPLAY_DIALOGUES: RoleplayDialogue[] = [
  ...HIGH_ROLEPLAY_1,
  ...HIGH_ROLEPLAY_2,
  ...HIGH_ROLEPLAY_BUSINESS,
];
