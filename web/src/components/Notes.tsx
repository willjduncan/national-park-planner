/** Plain text, with a blank line between paragraphs. */
export function Notes({ text }: Readonly<{ text: string }>) {
  return text.split(/\n{2,}/).map((para, n) => <p key={n} className="notes">{para}</p>);
}
