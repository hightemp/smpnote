import type { Attachment } from 'svelte/attachments';

const DELAY = 500;
let shown: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function hide() {
  clearTimeout(timer);
  shown?.remove();
  shown = null;
}

function show(owner: HTMLElement, text: string) {
  hide();
  shown = document.createElement('div');
  shown.className = 'tooltip';
  // The owner already has the same text as its accessible name.
  shown.ariaHidden = 'true';
  shown.textContent = text;
  document.body.append(shown);
  const anchor = owner.getBoundingClientRect();
  const { width, height } = shown.getBoundingClientRect();
  const x = anchor.left + anchor.width / 2 - width / 2;
  const below = anchor.bottom + 6;
  const y = below + height > window.innerHeight ? anchor.top - height - 6 : below;
  shown.style.left = `${Math.max(4, Math.min(x, window.innerWidth - width - 4))}px`;
  shown.style.top = `${y}px`;
}

/** Shows our own tooltip after a pause over the element. */
export function tooltip(text: () => string): Attachment<HTMLElement> {
  return (node) => {
    const enter = () => {
      clearTimeout(timer);
      timer = setTimeout(() => show(node, text()), DELAY);
    };
    node.addEventListener('pointerenter', enter);
    node.addEventListener('pointerleave', hide);
    node.addEventListener('pointerdown', hide);
    return () => {
      hide();
      node.removeEventListener('pointerenter', enter);
      node.removeEventListener('pointerleave', hide);
      node.removeEventListener('pointerdown', hide);
    };
  };
}
