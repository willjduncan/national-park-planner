/** "doc.govt.nz/huts" -> "https://doc.govt.nz/huts" */
export function webAddress(typed: string): string {
  const url = typed.trim();
  return !url || /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}

/** Only http and https: others, such as javascript:, could run code on the page. */
export const isWebAddress = (url: string) => URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);
