/** Runs effects outside of components. Returns a function that stops them. */
export const effectRoot = (run: () => void): (() => void) => $effect.root(run);
