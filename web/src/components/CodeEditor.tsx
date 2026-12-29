// The shader editor: CodeMirror with GLSL highlighting, the compile errors marked on their lines, and
// completion for the engine's uniforms, the shared helpers and the effect's own controls.
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type Completion, type CompletionContext } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, HighlightStyle, indentOnInput, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { shader } from '@codemirror/legacy-modes/mode/clike';
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { useEffect, useRef } from 'react';

export interface CodeError { line: number | null; text: string }

/** What the engine gives every effect: the inputs and the helpers of lib/platform.glsl. */
const ENGINE: Completion[] = [
  ['vUv', 'vec2: 0..1, top-left origin'], ['uSize', 'vec2: the screen in pixels'], ['uTime', 'float: seconds, scaled by Speed'],
  ['uStrength', 'float: 0.6..1, grows while the alarm is ignored'], ['uFade', 'float: fades the effect in and out'],
  ['uKind', 'float: 0 charged, 1 low battery'], ['uPercent', 'float: the battery level'], ['uLive', 'float: 1 on the alarm screen'],
  ['uCursor', 'vec2: the pointer, in pixels'], ['uTex0', 'sampler2D: first texture'], ['uTex1', 'sampler2D: second texture'], ['DETAIL', 'the detail level, 0 is the lowest'],
].map(([label, detail]) => ({ label, detail, type: 'variable' }));
const GLSL = ['float', 'int', 'bool', 'vec2', 'vec3', 'vec4', 'mat2', 'mat3', 'const', 'for', 'if', 'else', 'return', 'uniform',
  'abs', 'sin', 'cos', 'tan', 'atan', 'pow', 'exp', 'log', 'sqrt', 'floor', 'fract', 'mod', 'min', 'max', 'clamp', 'mix', 'step',
  'smoothstep', 'length', 'distance', 'dot', 'cross', 'normalize', 'reflect', 'texture'].map(label => ({ label, type: 'keyword' }));

/** The functions of the shared code, read from its text, so a new helper shows up without a change here. */
export const helpersOf = (...sources: string[]): Completion[] =>
  [...new Set(sources.flatMap(s => [...s.matchAll(/^(?:float|vec[234]|int|bool)\s+(\w+)\s*\(/gm)].map(m => m[1])))]
    .map(label => ({ label, type: 'function', detail: 'shared helper' }));

const look = HighlightStyle.define([
  { tag: t.keyword, color: '#7fd1ff' }, { tag: [t.typeName, t.standard(t.name)], color: '#5dffa8' },
  { tag: t.number, color: '#ffc46b' }, { tag: t.string, color: '#ffb0d0' }, { tag: [t.comment, t.lineComment, t.blockComment], color: '#7fae9f', fontStyle: 'italic' },
  { tag: t.meta, color: '#c9a7ff' }, { tag: t.operator, color: '#d7efe6' },
]);
const theme = EditorView.theme({
  // The page's own styles do not reach into the shadow root, so the editor's whole look is here.
  '&': { height: '100%', background: 'transparent', color: 'var(--ink)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '13px', lineHeight: '1.55' },
  '.cm-content': { padding: '14px 0', caretColor: 'var(--mint)' },
  '.cm-gutters': { background: 'transparent', color: 'var(--soft)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { background: 'var(--wash)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { background: 'rgb(93 255 168 / .22) !important' },
  '.cm-tooltip': { background: 'var(--panel)', border: '1px solid var(--line)', color: 'var(--ink)' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { background: 'rgb(93 255 168 / .25)', color: 'var(--ink)' },
}, { dark: true });

/**
 * [value] is read when the editor is made: give the editor a new key to start it over with other text.
 * [words] are the effect's own names (its controls), offered first.
 */
export function CodeEditor({ value, errors, words, helpers, onChange, readOnly = false }: {
  value: string; errors: CodeError[]; words: string[]; helpers: Completion[]; onChange: (text: string) => void; readOnly?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null), view = useRef<EditorView | null>(null);
  const latest = useRef({ onChange, words, helpers });
  latest.current = { onChange, words, helpers };

  useEffect(() => {
    const complete = (c: CompletionContext) => {
      const word = c.matchBefore(/\w+/);
      if (!word || (word.from === word.to && !c.explicit)) return null;
      const own = latest.current.words.map(label => ({ label, type: 'variable', detail: 'control', boost: 2 }));
      return { from: word.from, options: [...own, ...ENGINE, ...latest.current.helpers, ...GLSL], validFor: /^\w*$/ };
    };
    // CodeMirror adds its look as <style> elements, which the site's Content-Security-Policy (style-src 'self')
    // blocks, leaving an editor with no layout and its text pushed out of sight. Inside a shadow root it uses
    // constructed style sheets instead, which the policy allows.
    const shadow = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' });
    const inner = document.createElement('div');
    inner.style.height = '100%';
    shadow.replaceChildren(inner);
    const v = new EditorView({
      root: shadow,
      parent: inner,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), drawSelection(), history(), indentOnInput(),
          bracketMatching(), closeBrackets(), highlightSelectionMatches(), lintGutter(),
          StreamLanguage.define(shader), syntaxHighlighting(look), theme, EditorState.tabSize.of(4),
          autocompletion({ override: [complete] }),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
          // Read-only, it can still be reached, scrolled and copied from.
          EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly),
          EditorView.contentAttributes.of({ 'aria-label': 'Shader code', spellcheck: 'false', ...(readOnly ? { tabindex: '0', 'aria-readonly': 'true' } : {}) }),
          EditorView.updateListener.of(u => { if (u.docChanged) latest.current.onChange(u.state.doc.toString()); }),
        ],
      }),
    });
    view.current = v;
    return () => { v.destroy(); inner.remove(); view.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The compile errors, underlined on their lines. An error in the shared code has no line here.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const doc = v.state.doc;
    const marks: Diagnostic[] = errors.filter(e => e.line && e.line <= doc.lines).map(e => {
      const line = doc.line(e.line!);
      return { from: line.from, to: Math.max(line.from, line.to), severity: 'error', message: e.text };
    });
    v.dispatch(setDiagnostics(v.state, marks));
  }, [errors]);

  return <div ref={host} className="editor" />;
}
