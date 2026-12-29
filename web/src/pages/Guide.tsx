import { useQuery } from '@tanstack/react-query';
import { Marked } from 'marked';
import { useEffect, useRef, useState } from 'react';
import { Failed, Loading } from '../components/bits';
import { useWide } from '../lib/useWide';

// The page shows docs/shader-format.md, the same file the site serves at /guide.md, so the two never differ.
const REPO = 'https://github.com/kangfarih/ChargeAlarm/blob/main/docs/';
// The guide names the site by its main address; on the page that becomes the address it is open at, so a preview
// or another domain links to itself.
const SITE = 'https://battery-alarm-effects-studio.vercel.app';
const here = (url: string) => (url.startsWith(SITE + '/') || url === SITE ? location.origin + url.slice(SITE.length) : url);

// Links in the guide are written for the repo (../effects/README.md); on the site they open the file on GitHub.
const marked = new Marked({
  gfm: true,
  renderer: {
    link({ href, tokens }) {
      const text = this.parser.parseInline(tokens);
      if (href.startsWith('#')) return `<a href="${href}">${text}</a>`;
      const url = /^https?:/.test(href) ? here(href) : new URL(href, REPO).href;
      return `<a href="${url}" rel="noopener">${text.split(SITE).join(location.origin)}</a>`;
    },
    // Headings get ids, so a part of the guide can be linked to.
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      const id = text.replace(/<[^>]+>/g, '').toLowerCase().replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return `<h${depth} id="${id}">${text}</h${depth}>\n`;
    },
  },
});

interface Part { id: string; text: string }
/** The guide as a page, and its parts for the contents list, which is made from the headings and so never out of date. */
function read(text: string): { html: string; parts: Part[] } {
  // Wide tables scroll on their own on a phone, instead of the whole page.
  const html = (marked.parse(text) as string).replace(/<table>/g, '<div class="table"><table>').replace(/<\/table>/g, '</table></div>');
  const page = new DOMParser().parseFromString(html, 'text/html');
  return { html, parts: [...page.querySelectorAll('h2[id]')].map(h => ({ id: h.id, text: h.textContent ?? '' })) };
}

/** The contents: beside the text on a wide screen, with the part being read marked; folded above it on a phone. */
function Contents({ parts }: { parts: Part[] }) {
  const wide = useWide(), fold = useRef<HTMLDetailsElement>(null), [now, setNow] = useState('');
  useEffect(() => {
    if (!wide) return;
    const look = () => {
      const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      const seen = parts.filter(p => (document.getElementById(p.id)?.getBoundingClientRect().top ?? Infinity) < 140);
      // At the end of the page the last parts cannot reach the top, so there the one that was asked for counts.
      const asked = parts.find(p => '#' + p.id === location.hash && (document.getElementById(p.id)?.getBoundingClientRect().top ?? -1) >= 0);
      setNow((end ? asked ?? parts.at(-1) : seen.at(-1))?.id ?? '');
    };
    look();
    addEventListener('scroll', look, { passive: true });
    addEventListener('resize', look);
    return () => { removeEventListener('scroll', look); removeEventListener('resize', look); };
  }, [wide, parts]);
  const links = <ul>{parts.map(p => <li key={p.id}><a href={'#' + p.id} aria-current={wide && p.id === now ? 'location' : undefined} onClick={() => { if (fold.current) fold.current.open = false; }}>{p.text}</a></li>)}</ul>;
  return wide ? <nav className="contents" aria-label="Contents">{links}</nav>
    : <details ref={fold} className="contents"><summary>Contents</summary><nav aria-label="Contents">{links}</nav></details>;
}

export default function Guide() {
  useEffect(() => { document.title = 'Shader guide - Battery Alarm Effects Studio'; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, []);
  const guide = useQuery({
    queryKey: ['guide'],
    queryFn: async () => {
      const r = await fetch('/guide.md');
      if (!r.ok) throw new Error('The guide could not be loaded.');
      return read(await r.text());
    },
  });
  // A link to a part: the text arrives after the page opened, too late for the browser to find the part by itself.
  const ready = !!guide.data;
  useEffect(() => { if (ready && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, [ready]);
  return (
    <main id="main" className="text guide">
      {guide.data && <Contents parts={guide.data.parts} />}
      <div className="reading">
        <p className="soft small">For people and for AI agents. The same guide as plain text: <a href="/guide.md">{location.origin}/guide.md</a></p>
        {guide.isPending ? <Loading>Loading the guide…</Loading>
          : guide.isError ? <Failed error={guide.error} retry={() => guide.refetch()}>The guide could not be loaded.</Failed>
          : <div dangerouslySetInnerHTML={{ __html: guide.data.html }} />}
      </div>
    </main>
  );
}
