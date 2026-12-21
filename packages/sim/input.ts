/** One bit per control. A tick's input is the OR of the held controls, 0..15. */
export const Input = {
  throttle: 1,
  brake: 2,
  left: 4,
  right: 8,
} as const;

export const MAX_MASK = 15;
