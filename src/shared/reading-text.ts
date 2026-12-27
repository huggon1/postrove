/** Suppress only verbatim repeats. A differently titled section may carry information. */
export function withoutRepeatedTitle(markdown: string, title: string) {
  const heading = markdown.match(/^\s*# +([^\n]+)\n+/);
  return heading?.[1].trim() === title.trim()
    ? markdown.slice(heading[0].length)
    : markdown;
}

export function sameText(a: string, b: string) {
  return a.replace(/\s/g, "") === b.replace(/\s/g, "");
}
