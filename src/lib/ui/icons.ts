/** Outlines on a 10×10 grid, drawn with the current text color. */
export const icons = {
  plus: 'M5 1v8M1 5h8',
  close: 'M1 1l8 8M9 1l-8 8',
  minimize: 'M1 5h8',
  maximize: 'M1 1h8v8h-8z',
  restore: 'M1 3h6v6h-6zM3 3v-2h6v6h-2',
  down: 'M1 3l4 4l4-4',
  pin: 'M3 1h4M4 1v3l-2 2h6l-2-2v-3M5 6v4',
};
export type IconName = keyof typeof icons;
