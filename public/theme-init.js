(function () {
  var root = document.documentElement;
  var theme = 'nocturne';
  var grain = 'off';
  try {
    var savedTheme = localStorage.getItem('aeorbound_theme');
    if (
      savedTheme === 'nocturne' ||
      savedTheme === 'vellum' ||
      savedTheme === 'verdigris' ||
      savedTheme === 'ember' ||
      savedTheme === 'system'
    ) {
      theme = savedTheme;
    }
    if (localStorage.getItem('aeorbound_paper_grain') === 'on') {
      grain = 'on';
    }
  } catch (e) {
    // Ignore restricted storage access.
  }
  var resolved = theme;
  if (theme === 'system') {
    var dark = true;
    try {
      dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch (e) {
      dark = true;
    }
    resolved = dark ? 'nocturne' : 'vellum';
  }
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-grain', grain);
  try {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && window.getComputedStyle) {
      var pageColor = window.getComputedStyle(root).getPropertyValue('--page').trim();
      if (pageColor) meta.setAttribute('content', pageColor);
    }
  } catch (e) {
    // Ignore environments without computed styles.
  }
})();
