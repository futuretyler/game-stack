export type Action = "start" | "plus" | "minus" | "bad-delay";

/** The same transition drives the test Worker and offline replay. */
export const step = (state: number, action: Action): number => {
  if (action === "bad-delay") return -1;
  if (action === "start") return 12;
  return state + (action === "plus" ? 3 : -2);
};
