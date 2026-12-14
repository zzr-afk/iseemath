/** Editors own native undo/delete, including CodeMirror and IME composition. */
export function editorOwnsKey(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return true;
  return event.composedPath().some((target) => target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input,textarea,select,[role="textbox"],[role="dialog"],.cm-editor')));
}
