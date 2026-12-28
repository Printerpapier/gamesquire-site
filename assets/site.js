// Extracted from an inline <script> so gamesquire.app can have a CSP at all.
// Scripts in files are allowed by 'self'; inline ones would need a hash that
// breaks on every edit, or 'unsafe-inline', which defeats the point.
(function () {
    var STORAGE_KEY = 'gamesquire-theme';
    var root = document.documentElement;
    var toggle = document.getElementById('theme-toggle');

    function systemPrefersDark() {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    function effectiveTheme() {
      var stored = null;
      try {
        stored = localStorage.getItem(STORAGE_KEY);
      } catch (e) {
        /* localStorage unavailable (e.g. private browsing) — fall back to system */
      }
      if (stored === 'light' || stored === 'dark') return stored;
      return systemPrefersDark() ? 'dark' : 'light';
    }
    function applyTheme(theme, persist) {
      root.setAttribute('data-theme', theme);
      if (persist) {
        try {
          localStorage.setItem(STORAGE_KEY, theme);
        } catch (e) {
          /* ignore */
        }
      }
      if (toggle) {
        toggle.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      }
    }

    applyTheme(effectiveTheme(), false);
    if (toggle) {
      toggle.addEventListener('click', function () {
        applyTheme(effectiveTheme() === 'dark' ? 'light' : 'dark', true);
      });
    }
  })();

// Phone visitors: the store that fits the phone comes first and is one tap away.
(function () {
  var ua = navigator.userAgent || '';
  var android = /Android/i.test(ua);

  // Android: Google Play leads every row of store buttons.
  if (android) {
    document.querySelectorAll('.store-row').forEach(function (row) {
      var play = row.querySelector('a[href^="https://play.google.com/"]');
      if (play) row.insertBefore(play, row.firstElementChild);
    });
  }

  // Phones only, not the homepage: the header button leads to the phone's store, with the same link (and campaign tag)
  // as that store's button further down the page. iPads and desktops keep the web app.
  var iphone = /iPhone|iPod/.test(ua);
  if (!(iphone || (android && /Mobile/i.test(ua)))) return;
  if (location.pathname === '/' || location.pathname === '/index.html') return;
  var header = document.querySelector('.hero-nav .btn-beta');
  var store = document.querySelector('a.store-btn[href^="https://' + (iphone ? 'apps.apple.com' : 'play.google.com') + '/"]');
  if (header && store) {
    header.href = store.getAttribute('href');
    header.textContent = 'Get the app';
  }
})();
