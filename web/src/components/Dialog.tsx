import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Button = [value: string, text: string, main?: boolean];
interface Asked { key: number; title: string; body: ReactNode; buttons: Button[]; resolve: (value: string) => void }

const AskContext = createContext<(title: string, body?: ReactNode, ...buttons: Button[]) => Promise<string>>(async () => '');

/** A question in a dialog. Resolves with the pressed button's value, or '' when closed. */
export const useAsk = () => useContext(AskContext);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<Asked[]>([]), count = useRef(0);
  const ask = useCallback((title: string, body: ReactNode = null, ...buttons: Button[]) =>
    new Promise<string>(resolve => setAsked(a => [...a, { key: count.current++, title, body, buttons, resolve }])), []);
  return (
    <AskContext.Provider value={ask}>
      {children}
      {/* Each question has its own key: one asked right after another closed must open a dialog of its own. */}
      {asked.map(({ key, ...a }) => <AskDialog key={key} {...a} onDone={value => { a.resolve(value); setAsked(all => all.filter(x => x.key !== key)); }} />)}
    </AskContext.Provider>
  );
}

function AskDialog({ title, body, buttons, onDone }: Omit<Asked, 'key'> & { onDone: (value: string) => void }) {
  return (
    <Modal className="small-dialog" onClose={onDone} label={title}>
      {close => (
        <form method="dialog" onSubmit={e => { e.preventDefault(); close(buttons.find(b => b[2])?.[0] ?? ''); }}>
          <h2>{title}</h2>
          {body}
          <div className="row end">
            <button type="button" className="quiet" onClick={() => close('')}>{buttons.length ? 'Cancel' : 'Close'}</button>
            {buttons.map(([value, text, main]) => <button key={value} type={main ? 'submit' : 'button'} className={main ? 'main' : ''} onClick={main ? undefined : () => close(value)}>{text}</button>)}
          </div>
        </form>
      )}
    </Modal>
  );
}

/** A native dialog: it keeps the focus inside, and Escape closes it. A [light] one, like a menu, also closes by a press outside it. */
export function Modal({ children, onClose, className = '', label, light = false, style }: { children: (close: (value?: string) => void) => ReactNode; onClose: (value: string) => void; className?: string; label?: string; light?: boolean; style?: CSSProperties }) {
  const ref = useRef<HTMLDialogElement>(null);
  const done = useRef(onClose), ended = useRef(false);
  done.current = onClose;
  // The browser reports a closed dialog a moment later, and a press in that moment would be lost, so a button is
  // answered at once. The report is still what tells about Escape. Either way, the page hears of it once.
  const finish = useCallback((value: string) => {
    if (ended.current) return;
    ended.current = true;
    if (ref.current?.open) ref.current.close(value);
    done.current(value);
  }, []);
  useEffect(() => {
    const d = ref.current!;
    ended.current = false;
    d.showModal();
    // In development React runs this twice; the first close then arrives after the dialog opened again, and is not a real close.
    const closed = () => { if (!d.open) finish(d.returnValue); };
    d.addEventListener('close', closed);
    return () => { d.removeEventListener('close', closed); if (d.open) d.close(); };
  }, [finish]);
  const outside = (e: MouseEvent<HTMLDialogElement>) => {
    const d = ref.current!, r = d.getBoundingClientRect();
    if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) finish('');
  };
  // At the end of the page, so that it takes no styles from the part that opened it.
  return createPortal(<dialog ref={ref} className={className} style={style} aria-label={label} onClick={light ? outside : undefined}>{children(v => finish(v ?? ''))}</dialog>, document.body);
}
