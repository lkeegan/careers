type Kind = 'heart' | 'star';
const kinds: Record<string, Kind> = { '♥': 'heart', '★': 'star' };

/** Split text around its hearts and stars, calling draw(symbol, kind) for each one. */
export function withSymbols<T>(text: string | number, draw: (symbol: string, kind: Kind) => T): (string | T)[] {
  return String(text).split(/([♥★])/).filter(Boolean)
    // The variation selector stops Apple devices drawing an emoji heart instead.
    .map((part) => (kinds[part] ? draw(part + '\uFE0E', kinds[part]) : part));
}
