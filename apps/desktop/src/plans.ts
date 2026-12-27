// Whether a new video starts with a storyboard. The iPhone app suggests the
// same with the same words, so both devices offer the same first step.
const spoken =
  /\b(?:narrat\w*|voice-?\s?overs?|voiced?|explain\w*|tutorials?|lessons?|teach\w*|documentar(?:y|ies)|scripts?|story|stories|storyboards?|scenes)\b/i
const direct =
  /\b(?:trim\w*|captions?|subtitles?|cut (?:out|down|the)|shorten|crop\w*|remove|my (?:footage|clips?|recordings?|videos?))\b/i
// Such as "90 seconds" or "2 min". Longer videos are worth a plan.
function long(text: string) {
  return [
    ...text.matchAll(
      /(\d+(?:\.\d+)?)[\s-]*(s|secs?|seconds?|m|mins?|minutes?)\b/gi
    ),
  ].some(([, n, unit]) => Number(n) * (/^m/i.test(unit) ? 60 : 1) >= 45)
}
export function suggestsPlan(text: string, footage: boolean) {
  if (footage || direct.test(text)) return false
  return spoken.test(text) || long(text)
}

// What someone chose themself, for each draft. Kept with the draft, also after
// the app is closed.
const key = "storyboardFirst"
const read = (): Record<string, boolean> =>
  JSON.parse(localStorage.getItem(key) || "{}")
export const chosenPlan = (draft: string): boolean | undefined => read()[draft]
export function choosePlan(draft: string, plan?: boolean) {
  const all = read()
  if (plan === undefined) delete all[draft]
  else all[draft] = plan
  localStorage.setItem(key, JSON.stringify(all))
}
