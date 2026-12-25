// Claude API list prices in USD per million tokens: [input, cache read, output].
// Source: https://platform.claude.com/docs/en/about-claude/pricing
export const PRICES_AS_OF = '2026-12-23';
const PRICES = {
  'claude-fable-5-2': [8, 0.2, 40],
  'claude-fable-5-1': [10, 0.25, 50],
  'claude-fable-5': [10, 1, 50],
  'claude-opus-5-6': [4, 0.2, 20],
  'claude-opus-5-5': [4, 0.2, 20],
  'claude-opus-5': [5, 0.5, 25],
  'claude-opus-4-8': [5, 0.5, 25],
  'claude-opus-4-7': [5, 0.5, 25],
  'claude-opus-4-6': [5, 0.5, 25],
  'claude-opus-4-5': [5, 0.5, 25],
  'claude-sonnet-5-6': [2, 0.1, 10],
  'claude-sonnet-5-5': [2, 0.1, 10],
  'claude-sonnet-5': [2, 0.2, 10],
  'claude-sonnet-4-6': [3, 0.3, 15],
  'claude-haiku-5-5': [0.1, 0.01, 0.5],
  'claude-haiku-4-5': [1, 0.1, 5],
};
// Haiku 5.5 costs more for prompts over 100,000 tokens.
const LONG = { 'claude-haiku-5-5': [0.5, 0.05, 2.5] };

/** Cost of one reply in USD, or null when there is no price for it. Cache writes cost 1.25x input for 5 minutes and 2x for 1 hour. */
export function costOf({ model, input, write5m, write1h, read, output, standard, us }) {
  const id = String(model).replace(/-\d{8}$/, '');
  if (!standard || !Object.hasOwn(PRICES, id)) return null;
  const long = Object.hasOwn(LONG, id) && input + write5m + write1h + read > 100000;
  const [inRate, readRate, outRate] = long ? LONG[id] : PRICES[id];
  // US-only processing costs a tenth more. shortcut: the fee per web search is not in these figures; add it if searches ever show up in the usage.
  return (input * inRate + write5m * inRate * 1.25 + write1h * inRate * 2 + read * readRate + output * outRate) * (us ? 1.1 : 1) / 1e6;
}
