// Design sofort setzen (vor dem ersten Zeichnen), damit es nicht kurz hell aufblitzt
try {
  var t = localStorage.getItem('lernpfad-theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) {}
