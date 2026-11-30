// order: Elemente sortieren – Drag & Drop (Maus/Touch über Pointer Events) oder Pfeil-Buttons

import { h, icon, flip } from '../ui.js';
import { permutation, normalizeText } from '../check.js';

export function order(task, env) {
  const n = task.items.length;
  const perm = permutation(n, { differ: true, rng: env.rng });
  let locked = false;

  const list = h('ol.order-list', { 'aria-label': 'Reihenfolge' });
  const lis = perm.map((orig) => {
    const up = h('button.icon-btn.small', { type: 'button', 'aria-label': 'Nach oben', onclick: (e) => move(e.currentTarget.closest('li'), -1) }, icon('up'));
    const down = h('button.icon-btn.small', { type: 'button', 'aria-label': 'Nach unten', onclick: (e) => move(e.currentTarget.closest('li'), 1) }, icon('down'));
    const handle = h('span.order-handle', { 'aria-hidden': 'true' }, icon('grip'));
    const li = h('li.order-item', { dataset: { orig: String(orig) } }, handle, h('span.order-text.md', { html: env.md(task.items[orig], { inline: true }) }), h('span.order-arrows', up, down));
    attachDrag(li, handle);
    list.append(li);
    return li;
  });
  updateArrows();

  function currentOrder() {
    return [...list.children].map((li) => Number(li.dataset.orig));
  }

  function updateArrows() {
    const kids = [...list.children];
    kids.forEach((li, i) => {
      const [up, down] = li.querySelectorAll('.order-arrows button');
      up.disabled = locked || i === 0;
      down.disabled = locked || i === kids.length - 1;
    });
  }

  function move(li, dir) {
    if (locked) return;
    flip(list, () => {
      if (dir < 0 && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
      if (dir > 0 && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
    });
    updateArrows();
    env.onChange();
    // Fokus behalten (Tastatur-/Screenreader-Bedienung)
    const btn = li.querySelector(dir < 0 ? '.order-arrows button:first-child' : '.order-arrows button:last-child');
    if (btn && !btn.disabled) btn.focus();
  }

  function attachDrag(li, handle) {
    let startY = 0;
    let pid = null;
    const gap = () => parseFloat(getComputedStyle(list).rowGap) || 0;
    const onDown = (e) => {
      if (locked || (e.button !== undefined && e.button !== 0)) return;
      if (e.target.closest('button')) return;
      // Touch: nur über den Griff ziehen, sonst soll die Seite normal scrollen
      if (e.pointerType !== 'mouse' && !e.target.closest('.order-handle')) return;
      e.preventDefault();
      pid = e.pointerId;
      li.setPointerCapture(pid);
      startY = e.clientY;
      li.classList.add('dragging');
    };
    const onMove = (e) => {
      if (e.pointerId !== pid) return;
      let dy = e.clientY - startY;
      let next = li.nextElementSibling;
      while (next && dy > (next.offsetHeight + gap()) / 2) {
        const step = next.offsetHeight + gap();
        flip(list, () => list.insertBefore(next, li));
        startY += step;
        dy -= step;
        next = li.nextElementSibling;
      }
      let prev = li.previousElementSibling;
      while (prev && -dy > (prev.offsetHeight + gap()) / 2) {
        const step = prev.offsetHeight + gap();
        flip(list, () => list.insertBefore(li, prev));
        startY -= step;
        dy += step;
        prev = li.previousElementSibling;
      }
      li.style.transform = `translateY(${dy}px)`;
    };
    const onUp = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      li.classList.remove('dragging');
      li.style.transform = '';
      updateArrows();
      env.onChange();
    };
    li.addEventListener('pointerdown', onDown);
    li.addEventListener('pointermove', onMove);
    li.addEventListener('pointerup', onUp);
    li.addEventListener('pointercancel', onUp);
    handle.style.touchAction = 'none';
    li.style.touchAction = 'pan-y';
  }

  return {
    el: h('div.order', h('p.task-note', 'Ziehen oder mit den Pfeilen sortieren'), list),
    isReady: () => true,
    check() {
      locked = true;
      const cur = currentOrder();
      // Vergleich über den Text: gleich lautende Elemente sind austauschbar
      const okAt = cur.map((orig, i) => normalizeText(task.items[orig]) === normalizeText(task.items[i]));
      [...list.children].forEach((li, i) => {
        li.classList.add(okAt[i] ? 'correct' : 'wrong');
        li.style.touchAction = '';
      });
      updateArrows();
      return { correct: okAt.every(Boolean), given: cur.map((o) => task.items[o]).join(' → ') };
    },
    solutionHtml: () => `<ol>${task.items.map((it) => `<li>${env.md(it, { inline: true })}</li>`).join('')}</ol>`,
  };
}
