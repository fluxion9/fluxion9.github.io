// Applies the admin's theme before the first paint (a file, because the Content-Security-Policy
// doesn't allow inline scripts).
(function () {
  var pref;
  try { pref = localStorage.getItem('admin-theme'); } catch (e) {}
  var dark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
