/** One cycle in script time: the story, then the 490ms fade out, reset and fade in. */
export const EDITOR_DEMO_LOOP_MS = 4800;
export const EDITOR_DEMO_RESET_MS = 490;
/** Real time the story plays before the fade (the fade itself is extra). */
export const EDITOR_DEMO_ACTION_MS = 5000;
/** Slows every script beat evenly so the story fills EDITOR_DEMO_ACTION_MS. */
export const EDITOR_DEMO_SPEED =
  (EDITOR_DEMO_LOOP_MS - EDITOR_DEMO_RESET_MS) / EDITOR_DEMO_ACTION_MS;
/** One full cycle in real time, fade included (about 5.57s). */
export const EDITOR_DEMO_CYCLE_MS = Math.round(EDITOR_DEMO_LOOP_MS / EDITOR_DEMO_SPEED);
export const EDITOR_DEMO_PHONE_QUERY = "(max-width: 767px)";
