// 3D-Gans auf dem Lernpfad (nur wenn die Erklär-Gans eingeschaltet ist).
// Steht neben der aktuellen Lektion und watschelt nach einer abgeschlossenen Lektion zur nächsten.
// Das Modell ist aus einfachen Formen gebaut (keine Modelldatei). Ohne WebGL: 2D-Gans als Ersatz.

const W = 96; // CSS-Pixel der Zeichenfläche
const H = 112;
const SPEED = 150; // px pro Sekunde
const KEY = (pkgId) => `lernpfad-gans:${pkgId}`;

let THREE = null;

function remember(pkgId, lessonId) {
  try {
    localStorage.setItem(KEY(pkgId), lessonId);
  } catch {}
}
function recall(pkgId) {
  try {
    return localStorage.getItem(KEY(pkgId));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- Modell

function buildGoose() {
  const T = THREE;
  const toon = (color) => new T.MeshToonMaterial({ color });
  const white = toon(0xffffff);
  const grey = toon(0xe3e6ef);
  const orange = toon(0xf59f00);
  const blue = toon(0x4c6ef5);
  const black = new T.MeshBasicMaterial({ color: 0x23242c });
  const mesh = (geo, mat, setup) => {
    const m = new T.Mesh(geo, mat);
    setup?.(m);
    return m;
  };

  const root = new T.Group(); // steht auf dem Boden, dreht sich in Laufrichtung
  const body = new T.Group(); // wippt und wackelt
  body.position.y = 0.95;
  root.add(body);

  body.add(mesh(new T.SphereGeometry(0.75, 28, 20), white, (m) => {
    m.scale.set(0.86, 0.72, 1.12);
    m.position.z = -0.1;
  }));
  body.add(mesh(new T.ConeGeometry(0.3, 0.55, 18), white, (m) => {
    m.position.set(0, 0.22, -0.98);
    m.rotation.x = -(Math.PI / 2 + 0.55);
  }));
  const wings = [-1, 1].map((side) => {
    const w = mesh(new T.SphereGeometry(0.5, 20, 14), grey, (m) => {
      m.scale.set(0.18, 0.48, 0.92);
      m.position.set(side * 0.62, 0.06, -0.18);
      m.rotation.z = side * 0.15;
    });
    body.add(w);
    return w;
  });

  // Hals mit Kopf (Drehpunkt am Halsansatz → Nicken/Picken)
  const neck = new T.Group();
  neck.position.set(0, 0.32, 0.52);
  body.add(neck);
  neck.add(mesh(new T.CylinderGeometry(0.17, 0.25, 1.05, 18), white, (m) => {
    m.position.y = 0.5;
    m.rotation.x = 0.12;
  }));
  neck.add(mesh(new T.TorusGeometry(0.25, 0.075, 10, 26), blue, (m) => {
    m.position.y = 0.18;
    m.rotation.x = Math.PI / 2 + 0.12;
  }));
  neck.add(mesh(new T.BoxGeometry(0.13, 0.34, 0.05), blue, (m) => {
    m.position.set(0.14, 0.02, 0.24);
    m.rotation.set(0.25, 0.3, 0.25);
  }));
  const head = new T.Group();
  head.position.set(0, 1.08, 0.08);
  neck.add(head);
  head.add(mesh(new T.SphereGeometry(0.3, 24, 18), white, (m) => m.scale.set(0.95, 0.95, 1.05)));
  head.add(mesh(new T.ConeGeometry(0.11, 0.4, 18), orange, (m) => {
    m.rotation.x = Math.PI / 2;
    m.scale.set(1.25, 1, 0.75);
    m.position.set(0, -0.04, 0.4);
  }));
  for (const side of [-1, 1]) {
    head.add(mesh(new T.SphereGeometry(0.055, 12, 10), black, (m) => m.position.set(side * 0.2, 0.08, 0.16)));
    head.add(mesh(new T.SphereGeometry(0.018, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff }), (m) => m.position.set(side * 0.23, 0.11, 0.19)));
    head.add(mesh(new T.SphereGeometry(0.06, 10, 8), new T.MeshBasicMaterial({ color: 0xffb3b3, transparent: true, opacity: 0.7 }), (m) => {
      m.scale.set(1, 0.6, 0.4);
      m.position.set(side * 0.21, -0.07, 0.15);
    }));
  }

  // Beine (Drehpunkt an der Hüfte)
  const legs = [-1, 1].map((side) => {
    const leg = new T.Group();
    leg.position.set(side * 0.25, 0.55, 0);
    leg.add(mesh(new T.CylinderGeometry(0.05, 0.05, 0.5, 10), orange, (m) => (m.position.y = -0.25)));
    leg.add(mesh(new T.ConeGeometry(0.17, 0.32, 3), orange, (m) => {
      m.rotation.x = Math.PI / 2;
      m.scale.set(1, 1, 0.35);
      m.position.set(0, -0.52, 0.12);
    }));
    root.add(leg);
    return leg;
  });

  // weicher Schatten
  root.add(mesh(new T.CircleGeometry(0.85, 32), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.14, depthWrite: false }), (m) => {
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.01;
    m.scale.set(1, 1.3, 1);
  }));

  return { root, body, neck, head, legs, wings };
}

// ---------------------------------------------------------------- Pfad-Geometrie

function standPoint(wrap, container) {
  const node = wrap.querySelector('.node');
  const c = container.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  const x = Number(getComputedStyle(wrap).getPropertyValue('--x')) || 0;
  const side = x > 0.01 ? -1 : 1; // auf die Seite mit mehr Platz
  const cx = r.left - c.left + r.width / 2;
  const cy = r.top - c.top + r.height / 2;
  return { x: cx + side * (r.width / 2 + 34), y: cy + 22, side };
}

// ---------------------------------------------------------------- Läufer

/**
 * container: .path-Element; order: Lektions-IDs in Pfad-Reihenfolge; target: ID der aktuellen Lektion
 */
export async function attachGooseWalker(container, pkgId, order, target) {
  // warten, bis der Pfad im Dokument hängt (der Router fügt ihn erst nach dem Rendern ein)
  for (let i = 0; i < 120 && !container.isConnected; i++) await new Promise(requestAnimationFrame);
  if (!container.isConnected) return;
  await new Promise(requestAnimationFrame);

  const wraps = new Map([...container.querySelectorAll('.node-wrap[data-lesson]')].map((w) => [w.dataset.lesson, w]));
  if (!wraps.has(target)) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from = recall(pkgId);
  remember(pkgId, target);
  const fromIdx = order.indexOf(from);
  const toIdx = order.indexOf(target);
  const route = fromIdx >= 0 && fromIdx < toIdx && !reduce ? order.slice(fromIdx, toIdx + 1) : [target];

  try {
    THREE ||= await import('../vendor/three.module.min.js');
  } catch {
    return fallback2d(container, wraps.get(target));
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'gans-walker';
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    return fallback2d(container, wraps.get(target));
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, W / H, 0.1, 50);
  camera.position.set(0, 3.1, 7.2);
  camera.lookAt(0, 1.15, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9ca3b8, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(3, 6, 5);
  scene.add(sun);
  const g = buildGoose();
  scene.add(g.root);

  // Bildpunkt der Füße (Ursprung) → Zeichenfläche so verschieben, dass die Füße auf dem Zielpunkt stehen
  camera.updateMatrixWorld();
  const o = new THREE.Vector3(0, 0, 0).project(camera);
  const anchor = { x: ((o.x + 1) / 2) * W, y: ((1 - o.y) / 2) * H };
  container.append(canvas);

  const pts = () => route.map((id) => standPoint(wraps.get(id), container));
  let path = pts();
  let seg = 0;
  let segT = 0;
  let pos = { ...path[0] };
  let walking = path.length > 1;
  let yaw = path[0].side < 0 ? 0.5 : -0.5;
  let walkBlend = walking ? 1 : 0;
  let phase = 0;
  let idleAction = null;
  let nextIdle = performance.now() + 2500;
  let last = performance.now();
  let frame = 0;

  const place = () => {
    canvas.style.transform = `translate(${Math.round(pos.x - anchor.x)}px, ${Math.round(pos.y - anchor.y)}px)`;
  };
  place();

  const onResize = () => {
    path = walking ? pts() : [standPoint(wraps.get(target), container)];
    if (!walking) {
      pos = { ...path[0] };
      place();
    }
  };
  window.addEventListener('resize', onResize);

  function stop() {
    window.removeEventListener('resize', onResize);
    renderer.dispose();
    renderer.forceContextLoss?.();
  }

  function tick(now) {
    if (!canvas.isConnected) return stop();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (walking) {
      const a = path[seg];
      const b = path[seg + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      segT += (dt * SPEED) / len;
      phase += dt * SPEED * 0.085;
      const targetYaw = Math.atan2(dx, dy);
      yaw += angleDiff(targetYaw, yaw) * Math.min(1, dt * 8);
      if (segT >= 1) {
        seg++;
        segT = 0;
        if (seg >= path.length - 1) {
          walking = false;
          pos = { ...path[path.length - 1] };
          nextIdle = now + 1800;
        }
      }
      if (walking) pos = { x: a.x + dx * segT, y: a.y + dy * segT };
      place();
    } else {
      const idleYaw = path[path.length - 1].side < 0 ? 0.5 : -0.5;
      yaw += angleDiff(idleYaw, yaw) * Math.min(1, dt * 3);
    }
    walkBlend += ((walking ? 1 : 0) - walkBlend) * Math.min(1, dt * 6);

    // Pose
    const w = walkBlend;
    const s = Math.sin(phase);
    g.root.rotation.y = yaw;
    g.legs[0].rotation.x = s * 0.65 * w;
    g.legs[1].rotation.x = -s * 0.65 * w;
    g.body.position.y = 0.95 + Math.abs(s) * 0.07 * w + Math.sin(now / 600) * 0.012 * (1 - w);
    g.body.rotation.z = s * 0.13 * w;
    g.wings[0].rotation.z = -0.15 - Math.abs(s) * 0.12 * w;
    g.wings[1].rotation.z = 0.15 + Math.abs(s) * 0.12 * w;
    let nod = Math.sin(phase * 2) * 0.1 * w;
    let look = 0;

    // im Stand: ab und zu umschauen oder picken
    if (!walking && !reduce) {
      if (!idleAction && now > nextIdle) {
        idleAction = { kind: Math.random() < 0.55 ? 'look' : 'peck', start: now, dir: Math.random() < 0.5 ? -1 : 1 };
      }
      if (idleAction) {
        const t = (now - idleAction.start) / 1400;
        if (t >= 1) {
          idleAction = null;
          nextIdle = now + 3000 + Math.random() * 4000;
        } else {
          const bell = Math.sin(t * Math.PI);
          if (idleAction.kind === 'look') look = bell * 0.7 * idleAction.dir;
          else nod += Math.max(0, Math.sin(t * Math.PI * 3)) * 0.55 * bell;
        }
      }
    }
    g.neck.rotation.x = nod;
    g.head.rotation.y = look;

    // im Stand nur jedes zweite Bild zeichnen (Akku)
    if (walking || w > 0.02 || idleAction || frame++ % 2 === 0) renderer.render(scene, camera);
    if (reduce && !walking) return renderer.render(scene, camera); // einmal zeichnen, dann Ruhe
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // nach dem Ankommen sichtbar halten
  if (walking) {
    const end = wraps.get(target);
    const r = end.getBoundingClientRect();
    if (r.bottom > innerHeight - 60 || r.top < 60) end.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function fallback2d(container, wrap) {
  const p = standPoint(wrap, container);
  const el = document.createElement('span');
  el.className = 'gans-walker gans-walker-2d';
  el.setAttribute('aria-hidden', 'true');
  el.style.transform = `translate(${Math.round(p.x - 26)}px, ${Math.round(p.y - 58)}px)`;
  container.append(el);
}
