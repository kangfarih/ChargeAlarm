import { createContext, useCallback, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';

type Button = [value: string, text: string, main?: boolean];
interface Asked { title: string; body: ReactNode; buttons: Button[]; resolve: (value: string) => void }

const AskContext = createContext<(title: string, body?: ReactNode, ...buttons: Button[]) => Promise<string>>(async () => '');

/** A question in a dialog. Resolves with the pressed button's value, or '' when closed. */
export const useAsk = () => useContext(AskContext);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<Asked[]>([]);
  const ask = useCallback((title: string, body: ReactNode = null, ...buttons: Button[]) =>
    new Promise<string>(resolve => setAsked(a => [...a, { title, body, buttons, resolve }])), []);
  return (
    <AskContext.Provider value={ask}>
      {children}
      {asked.map((a, i) => <AskDialog key={i} {...a} onDone={value => { a.resolve(value); setAsked(all => all.filter(x => x !== a)); }} />)}
    </AskContext.Provider>
  );
}

function AskDialog({ title, body, buttons, onDone }: Asked & { onDone: (value: string) => void }) {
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
export function Modal({ children, onClose, className = '', label, light = false }: { children: (close: (value?: string) => void) => ReactNode; onClose: (value: string) => void; className?: string; label?: string; light?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const done = useRef(onClose);
  done.current = onClose;
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    // In development React runs this twice; the first close then arrives after the dialog opened again, and is not a real close.
    const closed = () => { if (!d.open) done.current(d.returnValue); };
    d.addEventListener('close', closed);
    return () => { d.removeEventListener('close', closed); if (d.open) d.close(); };
  }, []);
  const outside = (e: MouseEvent<HTMLDialogElement>) => {
    const d = ref.current!, r = d.getBoundingClientRect();
    if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close('');
  };
  return <dialog ref={ref} className={className} aria-label={label} onClick={light ? outside : undefined}>{children(v => ref.current?.close(v ?? ''))}</dialog>;
}
