import { useQuery } from '@tanstack/react-query';
import { Marked } from 'marked';
import { useEffect } from 'react';
import { Failed, Loading } from '../components/bits';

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

export default function Guide() {
  useEffect(() => { document.title = 'Shader guide - Battery Alarm Effects Studio'; return () => { document.title = 'Battery Alarm Effects Studio'; }; }, []);
  const guide = useQuery({
    queryKey: ['guide'],
    queryFn: async () => {
      const r = await fetch('/guide.md');
      if (!r.ok) throw new Error('The guide could not be loaded.');
      // Wide tables scroll on their own on a phone, instead of the whole page.
      return (marked.parse(await r.text()) as string).replace(/<table>/g, '<div class="table"><table>').replace(/<\/table>/g, '</table></div>');
    },
  });
  return (
    <main id="main" className="text guide">
      <p className="soft small">For people and for AI agents. The same guide as plain text: <a href="/guide.md">{location.origin}/guide.md</a></p>
      {guide.isPending ? <Loading>Loading the guide…</Loading>
        : guide.isError ? <Failed error={guide.error} retry={() => guide.refetch()}>The guide could not be loaded.</Failed>
        : <div dangerouslySetInnerHTML={{ __html: guide.data }} />}
    </main>
  );
}
