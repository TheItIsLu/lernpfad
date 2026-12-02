// Einstellungen: Design, alles freischalten, alles sichern, App-Version

import { h, icon } from '../ui.js';
import { store, saveSettings, applyGoose } from '../store.js';
import { exportAll } from '../importer.js';

export async function renderSettings(root, app) {
  app.setAccent(null);
  app.setHeader({ title: 'Einstellungen', back: '#/' });

  const themes = [
    ['light', 'Hell'],
    ['dark', 'Dunkel'],
    ['system', 'System'],
  ];
  const seg = h('div.segmented', { role: 'radiogroup', 'aria-label': 'Design' });
  for (const [val, label] of themes) {
    seg.append(
      h('button', {
        type: 'button',
        role: 'radio',
        'aria-checked': String(store.settings.theme === val),
        class: store.settings.theme === val ? 'on' : null,
        onclick: async () => {
          await saveSettings({ theme: val });
          app.applyTheme();
          app.refresh();
        },
      }, label)
    );
  }

  const unlock = h('input', { type: 'checkbox', role: 'switch', id: 'unlock-all' });
  unlock.checked = !!store.settings.unlockAll;
  unlock.addEventListener('change', () => saveSettings({ unlockAll: unlock.checked }));

  const goose = h('input', { type: 'checkbox', role: 'switch', id: 'goose' });
  goose.checked = !!store.settings.goose;
  goose.addEventListener('change', async () => {
    await saveSettings({ goose: goose.checked });
    applyGoose();
  });

  let persisted = null;
  try {
    persisted = await navigator.storage?.persisted?.();
  } catch {}

  root.replaceChildren(
    h(
      'div.screen.narrow.settings',
      h('section.set-group', h('h2', 'Design'), seg),
      h(
        'section.set-group',
        h('h2', 'Lernen'),
        h('label.switch-row', { for: 'goose' }, h('span.gans-mini', { 'aria-hidden': 'true' }), h('span', h('strong', 'Erklär-Gans'), h('small', 'Eine Gans erklärt dir Themen in einfachen Worten – in Zusammenfassungen, bei Hinweisen und nach dem Prüfen.')), goose, h('span.switch', { 'aria-hidden': 'true' })),
        h('label.switch-row', { for: 'unlock-all' }, h('span', h('strong', 'Alle Lektionen freischalten'), h('small', 'Jede Lektion ist sofort spielbar – praktisch zum Nachschlagen oder kurz vor der Prüfung.')), unlock, h('span.switch', { 'aria-hidden': 'true' }))
      ),
      h(
        'section.set-group',
        h('h2', 'Daten'),
        h('button.btn.ghost.block.left', { type: 'button', onclick: () => exportAll() }, icon('download'), h('span', h('strong', 'Alles sichern'), h('small', 'Alle Pakete mit Fortschritt als eine Lernstand-Datei – z. B. zum Übertragen aufs Tablet.'))),
        h('p.set-note', persisted === true ? 'Der Speicher ist als dauerhaft markiert.' : persisted === false ? 'Der Browser kann den Speicher bei Platzmangel leeren – sichere deinen Lernstand ab und zu. Als installierte App ist das selten.' : '')
      ),
      h('section.set-group', h('h2', 'Über'), h('div.about', h('span', 'Lernpfad'), h('span.muted', `Version ${self.LERNPFAD_VERSION || '?'}`)), h('p.set-note', 'Läuft komplett offline. Keine Konten, keine Server – alle Daten bleiben auf diesem Gerät.'))
    )
  );
}
