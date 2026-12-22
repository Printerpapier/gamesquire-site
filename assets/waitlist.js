// Extracted from an inline <script> so gamesquire.app can have a CSP at all.
// Scripts in files are allowed by 'self'; inline ones would need a hash that
// breaks on every edit, or 'unsafe-inline', which defeats the point.
//
// The news list (double opt-in): this only sends a confirmation email. functions/api/news-signup.js.
// Cloudflare Turnstile (the robot check) is loaded only once someone touches the form.

// The PUBLIC site key of the Turnstile widget (safe to publish). See docs/news-form-switch-on.md.
var TURNSTILE_SITE_KEY = '0x4AAAAAAG8TJxBL3fHX8v1b';

var MESSAGES = {
  sent: 'Almost there: check your inbox and tap the link to confirm. Already on the list? Then you are all set. No email after 10 minutes? Look in spam or try again later.',
  wait: 'One moment, checking that you are human. If a box appears, tick it.',
  check: 'We could not check that you are human. Please try again.',
  limit: 'No more sign-ups today. Please try again tomorrow.',
  failed: 'Could not submit right now, please try again.',
};

function setUpNewsForm(form) {
  var toast = document.getElementById('waitlist-toast');
  var configured = TURNSTILE_SITE_KEY.indexOf('PASTE_') !== 0;
  var loading = false;
  var widget = null;
  var token = '';
  var waiting = false;
  var sending = false;
  var broken = false;

  toast.setAttribute('role', 'status');

  function say(key) {
    toast.textContent = MESSAGES[key];
    toast.classList.add('show');
  }

  function fail(key) {
    if (waiting) say(key);
    waiting = false;
    token = '';
  }

  function render() {
    var box = document.createElement('div');
    box.style.flexBasis = '100%';
    form.appendChild(box);
    var options = {
      sitekey: TURNSTILE_SITE_KEY,
      action: 'news',
      theme: document.documentElement.getAttribute('data-theme') || 'auto',
      // "flexible" needs 300px.
      size: form.clientWidth < 300 ? 'compact' : 'flexible',
      callback: function (value) {
        token = value;
        if (waiting) {
          waiting = false;
          toast.classList.remove('show');
          if (form.reportValidity()) send();
        }
      },
      'expired-callback': function () {
        token = '';
      },
      'error-callback': function () {
        broken = true;
        fail('check');
      },
    };
    try {
      widget = window.turnstile.render(box, options);
    } catch (e) {
      box.remove();
      loading = false;
      fail('check');
    }
  }

  function load() {
    if (!configured || loading) return;
    loading = true;
    window.onNewsTurnstile = render;
    var script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onNewsTurnstile';
    script.async = true;
    script.onerror = function () {
      script.remove();
      loading = false;
      fail('check');
    };
    document.head.appendChild(script);
  }

  function send() {
    sending = true;
    var body = new FormData(form);
    body.set('cf-turnstile-response', token);
    token = '';
    fetch('/api/news-signup', { method: 'POST', headers: { 'Accept': 'application/json' }, body: body })
      .then(function (response) {
        if (response.status === 403) return say('check');
        if (response.status === 429) return say('limit');
        if (!response.ok) return say('failed');
        say('sent');
        form.reset();
        if (window.posthog) posthog.capture('waitlist_signup');
      })
      .catch(function () {
        say('failed');
      })
      .then(function () {
        sending = false;
        // A token works once: get the next one ready.
        if (widget !== null) window.turnstile.reset(widget);
      });
  }

  form.addEventListener('focusin', load);
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (sending) return;
    toast.classList.remove('show');
    if (configured && !token) {
      waiting = true;
      say('wait');
      // Some widget errors are not retried by Turnstile itself: try again, which reports again if it still fails.
      if (broken && widget !== null) {
        broken = false;
        window.turnstile.reset(widget);
      }
      load();
      return;
    }
    send();
  });
}

// This file is deferred, so the DOM is already parsed. Inline handlers are blocked by the CSP.
document.querySelectorAll('form[name="waitlist"]').forEach(setUpNewsForm);
