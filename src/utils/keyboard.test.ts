import { it, expect } from 'vitest';
import { editorOwnsKey } from './keyboard';

it.each(['input','textarea','.cm-editor','[role="dialog"]','canvas'])('respects the keyboard target %s', tag => {
  const root = document.createElement(tag.startsWith('.') || tag.startsWith('[') ? 'div' : tag);
  if (tag.startsWith('.')) root.className = tag.slice(1);
  if (tag.startsWith('[')) root.setAttribute('role','dialog');
  const child = root.appendChild(document.createElement('span'));
  let handled = false;
  root.addEventListener('keydown', e => { handled = editorOwnsKey(e); });
  child.dispatchEvent(new KeyboardEvent('keydown', {bubbles:true,key:'Backspace'}));
  expect(handled).toBe(tag !== 'canvas');
});
