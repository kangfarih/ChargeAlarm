import { useMemo, useState } from 'react';

type Line = { text: string; kind: '' | 'add' | 'del'; n?: number };
/** Longer runs of unchanged lines are folded to this many on each side. */
const FOLD = 8, KEPT = 3;

/** Every line of the new code, with the removed ones in their place. Longest common lines, so only real changes are marked. */
function compare(before: string, now: string): Line[] | null {
  const a = before.split('\n'), b = now.split('\n'), n = a.length, m = b.length;
  if (n * m > 4e6) return null;
  const best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const all: Line[] = [];
  for (let i = 0, j = 0; i < n || j < m;) {
    if (i < n && j < m && a[i] === b[j]) { all.push({ text: b[j], kind: '', n: ++j }); i++; }
    else if (i < n && (j >= m || best[i + 1][j] >= best[i][j + 1])) all.push({ text: a[i++], kind: 'del' });
    else all.push({ text: b[j], kind: 'add', n: ++j });
  }
  return all;
}

/** The code to review. For an update, what changed since the published version, with long unchanged parts folded. */
export function Changes({ now, before }: { now: string; before: string | null }) {
  const lines = useMemo(() => (before === null || before === now ? null : compare(before, now)), [now, before]);
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
  const line = (l: Line, i: number) => <div key={i} className={'line ' + l.kind}><span className="n">{l.kind === 'del' ? '\u2212' : l.kind === 'add' ? '+' : l.n}</span><span>{l.text || ' '}</span></div>;
  if (!lines) return <>
    {before === now && <p className="soft">The code is the same.</p>}
    {before !== null && before !== now && <p className="soft">It is too long to mark the changes, so this is all of the new code.</p>}
    <div className="code lines" tabIndex={0} role="region" aria-label="Code">{now.split('\n').map((text, i) => line({ text, kind: '', n: i + 1 }, i))}</div>
  </>;
  const out = [];
  for (let i = 0; i < lines.length;) {
    let end = i;
    while (end < lines.length && !lines[end].kind) end++;
    const from = i ? i + KEPT : 0, to = end < lines.length ? end - KEPT : end;
    if (end - i > FOLD && !opened.has(i)) {
      const start = i;
      for (let k = i; k < from; k++) out.push(line(lines[k], k));
      out.push(<button key={'fold' + start} type="button" className="fold" onClick={() => setOpened(new Set(opened).add(start))}>{to - from} unchanged lines</button>);
      for (let k = to; k < end; k++) out.push(line(lines[k], k));
    } else for (let k = i; k < end; k++) out.push(line(lines[k], k));
    i = end;
    while (i < lines.length && lines[i].kind) { out.push(line(lines[i], i)); i++; }
  }
  return <div className="code lines" tabIndex={0} role="region" aria-label="Changes from the published version">{out}</div>;
}
