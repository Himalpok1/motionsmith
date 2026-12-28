// What the makers of the models charge for their API, in US dollars for a
// million tokens. It is only used to show what work would cost at those prices.
// Claude: platform.claude.com/docs/en/about-claude/pricing
// Codex: developers.openai.com/api/docs/pricing (Standard)
const checked = "2026-12-27"

// New input, kept for 5 minutes, kept for an hour, read again, output.
const claude = {
  "claude-fable-5-2 claude-mythos-5-2": [8, 10, 16, 0.2, 40],
  "claude-fable-5-1 claude-mythos-5-1": [10, 12.5, 20, 0.25, 50],
  "claude-fable-5 claude-mythos-5": [10, 12.5, 20, 1, 50],
  "claude-opus-5-6 claude-opus-5-5": [4, 5, 8, 0.2, 20],
  "claude-opus-5 claude-opus-4-8 claude-opus-4-7 claude-opus-4-6 claude-opus-4-5":
    [5, 6.25, 10, 0.5, 25],
  "claude-opus-4-1 claude-opus-4 claude-opus-4-0": [15, 18.75, 30, 1.5, 75],
  "claude-sonnet-5-6 claude-sonnet-5-5": [2, 2.5, 4, 0.1, 10],
  "claude-sonnet-5": [2, 2.5, 4, 0.2, 10],
  "claude-sonnet-4-6 claude-sonnet-4-5 claude-sonnet-4 claude-sonnet-4-0": [
    3, 3.75, 6, 0.3, 15,
  ],
  "claude-haiku-5-5": [0.1, 0.125, 0.2, 0.01, 0.5],
  "claude-haiku-4-5": [1, 1.25, 2, 0.1, 5],
}
// The same columns, then what a long request costs. Older models don't charge
// for keeping input, so theirs is the price of new input.
const openai = {
  "gpt-6.3-astra gpt-6.2-astra": [
    [8, 10, 20, 0.4, 40],
    [16, 20, 40, 0.8, 60],
  ],
  "gpt-6.2-sol gpt-6.1-sol": [
    [2, 2.5, 5, 0.1, 10],
    [4, 5, 10, 0.2, 15],
  ],
  "gpt-6.1-terra": [
    [1, 1.25, 2.5, 0.05, 5],
    [2, 2.5, 5, 0.1, 7.5],
  ],
  "gpt-6-astra": [
    [10, 12.5, 25, 1, 50],
    [20, 25, 50, 2, 75],
  ],
  "gpt-6-sol": [
    [2, 2.5, 5, 0.2, 10],
    [4, 5, 10, 0.4, 15],
  ],
  "gpt-6-luna": [
    [0.1, 0.125, 0.25, 0.01, 0.5],
    [0.2, 0.25, 0.5, 0.02, 0.75],
  ],
  "gpt-5.6-sol": [
    [5, 6.25, 12.5, 0.5, 30],
    [10, 12.5, 25, 1, 45],
  ],
  "gpt-5.6-terra": [
    [2, 2.5, 5, 0.2, 12],
    [4, 5, 10, 0.4, 18],
  ],
  "gpt-5.6-luna": [
    [0.2, 0.25, 0.5, 0.02, 1.2],
    [0.4, 0.5, 1, 0.04, 1.8],
  ],
  "gpt-5.5": [
    [5, 5, 5, 0.5, 30],
    [10, 10, 10, 1, 45],
  ],
  "gpt-5.4": [
    [2.5, 2.5, 2.5, 0.25, 15],
    [5, 5, 5, 0.5, 22.5],
  ],
  "gpt-5.4-mini": [[0.75, 0.75, 0.75, 0.075, 4.5]],
  "gpt-5.4-nano": [[0.2, 0.2, 0.2, 0.02, 1.25]],
  "gpt-5.2": [[1.75, 1.75, 1.75, 0.175, 14]],
  "gpt-5.1": [[1.25, 1.25, 1.25, 0.125, 10]],
  "gpt-5.3-codex": [[1.75, 1.75, 1.75, 0.175, 14]],
}

// The same model has a few spellings: anthropic/claude-opus-5.6, a date at the
// end, or [1m] for its larger context.
function plainName(model) {
  return String(model ?? "")
    .toLowerCase()
    .replace(/^.*\//, "")
    .replace(/^(?:[a-z]+\.)?anthropic\./, "")
    .replace(/\[[^\]]*\]$/, "")
    .replace(/-v\d+:\d+$/, "")
    .replace(/[-@](?:20\d{6}|20\d\d-\d\d-\d\d)$/, "")
    .replace(/-latest$/, "")
    .replaceAll(".", "-")
}
const known = new Map()
const add = (names, price) => {
  for (const name of names.split(" ")) known.set(plainName(name), price)
}
for (const [names, usual] of Object.entries(claude))
  add(names, { usual, long: usual, over: Infinity })
add("claude-haiku-5-5", {
  usual: claude["claude-haiku-5-5"],
  long: [0.5, 0.625, 1, 0.05, 2.5],
  over: 100000,
})
for (const [names, [usual, long]] of Object.entries(openai))
  add(names, { usual, long: long ?? usual, over: long ? 272000 : Infinity })

const priceOf = (model) => known.get(plainName(model))

// One request, in dollars. Undefined when the price isn't known.
function costOf(model, { input, write, write1h, cached, output }) {
  const price = priceOf(model)
  if (!price) return
  const long = input + write + write1h + cached > price.over
  const rates = long ? price.long : price.usual
  return (
    [input, write, write1h, cached, output].reduce(
      (sum, tokens, i) => sum + tokens * rates[i],
      0
    ) / 1e6
  )
}
module.exports = { checked, plainName, priceOf, costOf }
