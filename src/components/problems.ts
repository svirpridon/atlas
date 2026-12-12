// Build validation in the UI: anything the game wouldn't allow gets the "invalid" class (a
// thin red outline) and a tooltip listing what's wrong.

// A tooltip with what's wrong appended, one problem per line.
export function withProblems(text: string, problems: Array<string> = []): string {
  return [text, ...problems.map((problem) => `⚠ ${problem}`)].join("\n");
}
