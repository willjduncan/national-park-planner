/** Links to the photo's source when there is one, as Creative Commons licenses ask. */
export function PhotoCredit({ credit, url }: Readonly<{ credit: string; url?: string }>) {
  return url ? <a href={url} target="_blank" rel="noreferrer">{credit}</a> : <>{credit}</>;
}
