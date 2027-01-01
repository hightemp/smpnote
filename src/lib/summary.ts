import type { FileFormat } from './files';

export interface Summary {
  characters: number;
  charactersWithoutSpaces: number;
  words: number;
  lines: number;
  /** Size when saved in the given format. */
  bytes: number;
}

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

/** Describes a text whose line breaks are `\n`. */
export function summarize(text: string, { encoding, bom, eol }: FileFormat): Summary {
  const surrogates = count(text, /[\uD800-\uDBFF][\uDC00-\uDFFF]/g);
  const characters = text.length - surrogates;
  const breaks = count(text, /\n/g);
  const stored = eol === 'crlf' ? breaks : 0;
  let bytes: number;
  if (encoding === 'UTF-8') bytes = new TextEncoder().encode(text).length + stored + (bom ? 3 : 0);
  else if (encoding.startsWith('UTF-16')) bytes = 2 * (text.length + stored) + (bom ? 2 : 0);
  // All other encodings offered by the program use one byte per character.
  else bytes = characters + stored;
  return {
    characters,
    charactersWithoutSpaces: characters - count(text, /\s/g),
    words: count(text, /[\p{L}\p{N}_]+(?:['’-][\p{L}\p{N}_]+)*/gu),
    lines: breaks + 1,
    bytes,
  };
}
