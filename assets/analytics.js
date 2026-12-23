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

// The link tags this site passes on (23 Dec 2026): the words below, the same for everybody who taps that link. Three are
// not ours: chatgpt.com, gemini and ig (Instagram) add those words to their own links. A source that is not listed is
// passed on under its own name when it reads like a plain site name (gsPlainName; Vincent, 23 Dec 2026); an unlisted
// medium or campaign is left out. Never the referring website, and nothing is stored in the browser. The app keeps the
// same list and check (GameSquire repo, src/lib/signup-source-parse.ts): change both together.
var GS_TAGS = {
  utm_source: /^(reddit|bluesky|x|instagram|tiktok|youtube|linkedin|mastodon|press|bgg|discord|club|tally|alternativeto|indiehackers|saashub|newsletter|app|friend|gift|facebook|website|chatgpt|chatgpt\.com|gemini|ig)$/,
  utm_medium: /^(social|email|share|social_share|directory|listing|list|invite|agent|post|comment|profile|guide-page)$/,
  utm_campaign: /^(marketing|new_post|reply|outreach|listing|year_tally|tally|gift|profile|play_moment|stats_card|challenge_done|release-\d{1,2}-\d{1,2}-\d{1,2}|year-(december|january|midyear)|how-to-play-[a-z0-9-]{1,38})$/
};
// Copied word for word from the app's isPlainSourceName, together with its test cases.
function gsPlainName(source) {
  // 2 to 30 characters, starting with a letter.
  if (!/^[a-z][a-z0-9._-]{1,29}$/.test(source)) return false;
  // Long numbers, also when split up (phone and member numbers).
  if (/\d{5}/.test(source) || source.replace(/\D/g, '').length > 6) return false;
  // A run of hex characters with a digit in it (ids, hashes, parts of a UUID).
  if ((source.match(/[a-f0-9]{8,}/g) || []).some(function (run) { return /\d/.test(run); })) return false;
  // Random codes: letters and digits taking turns, or a long stretch without a vowel.
  return source.split(/[._-]/).every(function (part) {
    return (part.match(/[a-z](?=\d)|\d(?=[a-z])/g) || []).length < 3 && !/[bcdfghjklmnpqrstvwxz]{6}/.test(part);
  });
}
function gsOwnTag(search) {
  var given = new URLSearchParams(search);
  var tag = new URLSearchParams();
  Object.keys(GS_TAGS).forEach(function (key) {
    var value = String(given.get(key) || '').toLowerCase();
    if (GS_TAGS[key].test(value) || (key === 'utm_source' && gsPlainName(value))) tag.set(key, value);
  });
  return tag.has('utm_source') ? tag : null;
}

document.addEventListener('DOMContentLoaded', function () {
  // An earlier version kept the tag in this tab for 30 minutes. Clear what it left behind.
  try { sessionStorage.removeItem('gs_utm'); } catch (e) {}
  var utmParams = gsOwnTag(window.location.search);
  if (!utmParams) return;
  function addTag(url) {
    utmParams.forEach(function (value, key) { if (!url.searchParams.has(key)) url.searchParams.set(key, value); });
    return url;
  }
  // Links to our other pages: a tagged link lands on one page, but the visitor often taps through to another before the
  // web-app or store button, so the tag goes along in the address.
  document.querySelectorAll('a[href^="/"]').forEach(function (link) {
    var url = new URL(link.href);
    if (url.origin !== window.location.origin || url.pathname.indexOf('/assets/') === 0) return; // pages only, not pictures
    link.href = addTag(url).toString();
  });
  document.querySelectorAll('a[href^="https://my.gamesquire.app"]').forEach(function (link) {
    link.href = addTag(new URL(link.href)).toString();
  });

  // Store buttons: pass the visit's source on. Google Play carries it in the install referrer
  // (the app reads it after install); the App Store only counts it in App Store Connect (ct/pt).
  // A link that already carries a referrer or ct is never overwritten.
  var src = utmParams.get('utm_source');
  var ref = utmParams.toString();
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
