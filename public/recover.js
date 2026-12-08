// If the app's own script or styles fail to load (a page kept open from before a new
// deploy asks for files that no longer exist), reload once to pick up the new version.
addEventListener(
  'error',
  function (e) {
    var t = e.target;
    var url = (t && (t.src || t.href)) || '';
    if (!/\/assets\//.test(url)) return;
    try {
      if (sessionStorage.getItem('chonk.reloaded')) return;
      sessionStorage.setItem('chonk.reloaded', '1');
    } catch (_) {}
    location.reload();
  },
  true,
);
