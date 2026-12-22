// Extracted from an inline <script> so gamesquire.app can have a CSP at all.
// Scripts in files are allowed by 'self'; inline ones would need a hash that
// breaks on every edit, or 'unsafe-inline', which defeats the point.
// Bots and non-production hosts send nothing (26 Nov 2026): only the real domain, never automation or crawlers.
var gsUA = navigator.userAgent || '';
var gsCapture = location.hostname === 'gamesquire.app' && navigator.webdriver !== true && gsUA !== '' &&
  !/bot|crawl|spider|headless|lighthouse|preview|fetch|curl|python|go-http/i.test(gsUA);
// Everything after # in a page address stays in the browser: it can hold a private token. This runs on every event
// before it is sent and cleans all addresses in it, referrers, link targets and heatmap keys included.
function gsNoHash(v) {
  if (typeof v === 'string') return /^[a-z][a-z0-9+.-]*:\/\//i.test(v) || v.charAt(0) === '/' ? v.split('#')[0] : v;
  if (Array.isArray(v)) return v.map(gsNoHash);
  if (v && Object.prototype.toString.call(v) === '[object Object]') {
    var out = {};
    Object.keys(v).forEach(function (k) { out[gsNoHash(k)] = gsNoHash(v[k]); });
    return out;
  }
  return v;
}
function gsBeforeSend(event) {
  if (!event) return event;
  ['properties', '$set', '$set_once'].forEach(function (k) { if (event[k]) event[k] = gsNoHash(event[k]); });
  return event;
}
if (gsCapture) {
!function(t,e){var o,n,p,r;e.__SV||(window.posthog && window.posthog.__loaded)||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}p||((p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",p.onerror=function(){p=null},(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r));var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="Oo Lo $o init rl nl tl el ll pa il hl Ko capture sl Ao gl calculateEventProperties pl register register_once register_for_session unregister unregister_for_session Xo ml getFeatureFlag getFeatureFlagPayload getFeatureFlagResult getAllFeatureFlags isFeatureEnabled reloadFeatureFlags updateFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSurveysLoaded onSessionId getSurveys getActiveMatchingSurveys renderSurvey displaySurvey cancelPendingSurvey canRenderSurvey canRenderSurveyAsync wl identify setPersonProperties unsetPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset kl shutdown setIdentity clearIdentity get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException addExceptionStep captureLog startExceptionAutocapture stopExceptionAutocapture loadToolbar get_property getSessionProperty yl cl createPersonProfile setInternalOrTestUser bl Do No opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing get_explicit_consent_status is_capturing clear_opt_in_out_capturing dl debug ma kn getPageViewId captureTraceFeedback captureTraceMetric Go".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
posthog.init('phc_mfD2teKjbBUVgLeGFnXqNF4cNJecNcyhpLp5b6iLtdji', {
  api_host: 'https://e.gamesquire.app',
  ui_host: 'https://eu.posthog.com',
  defaults: '2026-05-30',
  cookieless_mode: 'always',
  autocapture: false,
  enable_heatmaps: true,
  person_profiles: 'identified_only',
  before_send: gsBeforeSend,
});
}

document.addEventListener('click', function (e) {
  if (!window.posthog) return;
  var link = e.target.closest('a[href]');
  if (!link) return;
  if (/^https?:\/\/(www\.)?(weeksquire\.com|gamesquire\.app|my\.gamesquire\.app|beta\.gamesquire\.app|apps\.apple\.com|testflight\.apple\.com|play\.google\.com|buy\.stripe\.com)/.test(link.href)) {
    posthog.capture('outbound_app_click', { href: gsNoHash(link.href), link_text: link.textContent.trim() });
  }
});

document.addEventListener('DOMContentLoaded', function () {
  var utmParams = new URLSearchParams();
  new URLSearchParams(window.location.search).forEach(function (value, key) {
    if (key.indexOf('utm_') === 0) utmParams.append(key, value);
  });
  // Remember the tag for the rest of the visit (17 Nov 2026): a tagged short link lands on one page, but the visitor
  // often taps through to another page before the web-app button, which used to lose the source ("Website, reason
  // unknown"). A fresh tag replaces an older one; a stored one expires after 30 minutes.
  var KEY = 'gs_utm';
  try {
    if (utmParams.toString()) {
      sessionStorage.setItem(KEY, JSON.stringify({ q: utmParams.toString(), t: Date.now() }));
    } else {
      var saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (saved && saved.q && Date.now() - saved.t < 30 * 60 * 1000) utmParams = new URLSearchParams(saved.q);
    }
  } catch (e) {}
  if (!utmParams.toString()) return;
  document.querySelectorAll('a[href^="https://my.gamesquire.app"]').forEach(function (link) {
    var url = new URL(link.href);
    utmParams.forEach(function (value, key) { if (!url.searchParams.has(key)) url.searchParams.set(key, value); });
    link.href = url.toString();
  });

  // Store buttons: pass the visit's source on. Google Play carries it in the install referrer
  // (the app reads it after install); the App Store only counts it in App Store Connect (ct/pt).
  // Values are limited to a-z0-9._- (the app's parser keeps only those). A link that already
  // carries a referrer or ct is never overwritten.
  var clean = function (v) {
    v = String(v || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 60);
    return v;
  };
  var src = clean(utmParams.get('utm_source'));
  if (!src) return;
  var med = clean(utmParams.get('utm_medium'));
  var camp = clean(utmParams.get('utm_campaign'));
  var ref = 'utm_source=' + src + (med ? '&utm_medium=' + med : '') + (camp ? '&utm_campaign=' + camp : '');
  document.querySelectorAll('a[href^="https://play.google.com/"]').forEach(function (link) {
    var url = new URL(link.href);
    if (url.searchParams.has('referrer')) return;
    url.searchParams.set('referrer', ref);
    link.href = url.toString();
  });
  document.querySelectorAll('a[href^="https://apps.apple.com/"]').forEach(function (link) {
    var url = new URL(link.href);
    if (url.searchParams.has('ct')) return;
    url.searchParams.set('ct', src);
    url.searchParams.set('pt', '129168901');
    link.href = url.toString();
  });
});
