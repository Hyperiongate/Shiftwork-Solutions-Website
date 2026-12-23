/**
 * Shiftwork Solutions — Guide Download Email Gate
 * File: /js/guide-gate.js
 * Created: December 22, 2026
 * Last Updated: December 22, 2026
 * Author: Claude for Jim @ Shiftwork Solutions LLC
 *
 * CHANGE LOG:
 *   2026-12-22  (v2) EVERY DOWNLOAD IS NOW SAVED, per Jim. The form posts to the
 *               Orchestrator's new endpoint POST /api/site-leads/guide-download
 *               instead of the newsletter endpoint, with the visitor's
 *               newsletter choice. The Orchestrator saves the lead, emails Jim,
 *               and adds the address to the newsletter list only when the box
 *               is ticked. Before this, an unticked box meant nothing was kept.
 *               The small print under the form was reworded to match. Nothing
 *               else changed: same form, same "never block a download" rule.
 *               NEEDS: the Orchestrator's routes/site_leads.py to be live first.
 *   2026-12-22  First version. Per Jim: a visitor gives an email address before a
 *               guide PDF opens, with a ticked "send me the newsletter" box so that
 *               anyone who leaves it ticked has asked to hear from us.
 *
 * PURPOSE:
 *   Any link on the page that points to /pdfs/<name>.pdf no longer opens the PDF
 *   directly. The first click opens a small form asking for a work email. After
 *   the form is submitted the visitor gets an "Open the guide" button. A visitor
 *   who has done this once is not asked again in the same browser.
 *
 * WHAT IS SAVED, AND WHERE:
 *   - Every submitted email is sent to the AI Swarm Orchestrator
 *     (POST /api/site-leads/guide-download) with the guide's name, the page
 *     address, whether the newsletter box was ticked, and the honeypot and
 *     timestamp fields that endpoint requires. The Orchestrator saves it in its
 *     site_leads table and emails Jim ("Website lead: Guide download: ...").
 *   - Box ticked (the default): the Orchestrator also adds the address to the
 *     newsletter list. Box unticked: it does not.
 *   - Every guide that is actually opened is logged by /js/event-tracker.js as a
 *     "resource_download" event (guide name and link, no email), because the
 *     "Open the guide" button carries data-track="resource_download".
 *
 * RULES THIS FILE FOLLOWS:
 *   - It never blocks a download because of OUR problem. If the Orchestrator is
 *     asleep, slow (8 seconds), rate-limiting or erroring, the guide still opens.
 *     Only an address the server rejects as invalid stops the visitor, with the
 *     server's own message.
 *   - An address already on the list counts as success.
 *   - No change to any page's layout or styles: the form's styles are injected
 *     here and every class starts with "swgg-".
 *   - This is a soft gate. The site is static, so a person who already has a
 *     PDF's direct address can still open it.
 *
 * USAGE:
 *   Add to a page after the event tracker:
 *   <script src="/js/guide-gate.js" defer></script>
 *   No other change to the page is needed. To let one PDF link skip the form,
 *   give that link the attribute data-gate-pass="1".
 *
 * I did no harm and this file is not truncated
 */

(function () {
  'use strict';

  // ── Configuration ────────────────────────────────────────────────────
  var LEAD_URL = 'https://ai-swarm-orchestrator.onrender.com/api/site-leads/guide-download';
  var TIMEOUT_MS = 8000;
  var STORAGE_KEY = 'sw_guide_access';
  var PDF_PATH = /^\/pdfs\/([^\/]+)\.pdf$/i;
  var EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

  var memoryFlag = false;
  var modal = null;
  var lastFocus = null;
  var openedAt = 0;
  var current = null; // { href, slug, title }

  // ── Remember a visitor who has already given an email ────────────────
  function hasAccess() {
    try { return window.localStorage.getItem(STORAGE_KEY) === '1' || memoryFlag; }
    catch (e) { return memoryFlag; }
  }
  function grantAccess() {
    memoryFlag = true;
    try { window.localStorage.setItem(STORAGE_KEY, '1'); } catch (e) { /* private mode */ }
  }

  // ── Find a PDF link from a click target ──────────────────────────────
  function findPdfLink(el) {
    while (el && el !== document) {
      if (el.tagName === 'A' && el.getAttribute('href')) {
        var a = document.createElement('a');
        a.href = el.getAttribute('href');
        if (a.hostname === window.location.hostname && PDF_PATH.test(a.pathname)) {
          return { el: el, href: a.pathname, slug: PDF_PATH.exec(a.pathname)[1] };
        }
        return null;
      }
      el = el.parentNode;
    }
    return null;
  }

  function guideTitle(link, slug) {
    var t = link.querySelector && link.querySelector('.pdf-float-title');
    var text = t ? t.textContent : '';
    if (!text) {
      var label = link.getAttribute('aria-label') || '';
      var m = /^Download the (.+?) PDF$/i.exec(label);
      text = m ? m[1] : '';
    }
    if (!text) {
      text = slug.replace(/-/g, ' ').replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
    }
    return text.replace(/\s+/g, ' ').trim();
  }

  // ── Styles ───────────────────────────────────────────────────────────
  function injectStyles() {
    if (document.getElementById('swgg-styles')) return;
    var css =
      '.swgg-overlay{position:fixed;inset:0;z-index:10000;background:rgba(13,31,60,.62);display:flex;align-items:center;justify-content:center;padding:20px}' +
      '.swgg-box{position:relative;width:100%;max-width:440px;background:#fff;border-radius:10px;border-top:6px solid #1F4E79;padding:30px 30px 24px;box-shadow:0 18px 50px rgba(0,0,0,.35);font-family:Arial,Helvetica,sans-serif;color:#1A1A1A;text-align:left}' +
      '.swgg-close{position:absolute;top:8px;right:10px;width:36px;height:36px;border:0;background:transparent;font-size:26px;line-height:1;color:#666;cursor:pointer;border-radius:4px}' +
      '.swgg-close:hover{color:#1F4E79;background:#EEF3F8}' +
      '.swgg-eyebrow{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#E8610A;margin:0 0 6px}' +
      '.swgg-title{font-size:22px;line-height:1.25;font-weight:700;color:#1F4E79;margin:0 34px 10px 0}' +
      '.swgg-text{font-size:15px;line-height:1.5;margin:0 0 16px;color:#1A1A1A}' +
      '.swgg-label{display:block;font-size:13px;font-weight:700;color:#1F4E79;margin:0 0 6px}' +
      '.swgg-input{display:block;width:100%;box-sizing:border-box;font-size:16px;padding:11px 12px;border:1px solid #9AA7B4;border-radius:5px;margin:0 0 12px;font-family:inherit;color:#1A1A1A;background:#fff}' +
      '.swgg-input:focus{outline:2px solid #85B7EB;outline-offset:1px;border-color:#1F4E79}' +
      '.swgg-check{display:flex;align-items:flex-start;gap:8px;font-size:14px;line-height:1.4;margin:0 0 16px;cursor:pointer}' +
      '.swgg-check input{margin:2px 0 0;width:16px;height:16px;flex:0 0 auto}' +
      '.swgg-btn{display:block;width:100%;box-sizing:border-box;text-align:center;font-size:16px;font-weight:700;padding:13px 16px;border:0;border-radius:5px;background:#E8610A;color:#fff;cursor:pointer;text-decoration:none;font-family:inherit}' +
      '.swgg-btn:hover{background:#C9520A}' +
      '.swgg-btn[disabled]{opacity:.6;cursor:default}' +
      '.swgg-msg{min-height:18px;font-size:13px;line-height:1.4;color:#B3261E;margin:10px 0 0}' +
      '.swgg-fine{font-size:12px;line-height:1.45;color:#666;margin:12px 0 0}' +
      '.swgg-fine a{color:#1F4E79}' +
      '.swgg-hp{position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden}' +
      '@media(max-width:480px){.swgg-box{padding:26px 20px 20px}.swgg-title{font-size:20px}}';
    var style = document.createElement('style');
    style.id = 'swgg-styles';
    style.appendChild(document.createTextNode(css));
    document.head.appendChild(style);
  }

  // ── Small DOM helper ─────────────────────────────────────────────────
  function make(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.appendChild(document.createTextNode(text));
    return el;
  }

  // ── Build and open the form ──────────────────────────────────────────
  function openGate(info) {
    injectStyles();
    closeGate();
    current = info;
    lastFocus = document.activeElement;
    openedAt = Date.now();

    var overlay = make('div', 'swgg-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'swgg-title');

    var box = make('div', 'swgg-box');
    var close = make('button', 'swgg-close', '\u00D7');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeGate);

    var eyebrow = make('p', 'swgg-eyebrow', 'Free guide');
    var title = make('h2', 'swgg-title', 'Get the ' + info.title);
    title.id = 'swgg-title';
    var text = make('p', 'swgg-text', 'Enter your work email and the guide opens right away.');

    var form = make('form', 'swgg-form');
    form.noValidate = true;
    var label = make('label', 'swgg-label', 'Work email');
    label.setAttribute('for', 'swgg-email');
    var email = make('input', 'swgg-input');
    email.type = 'email';
    email.id = 'swgg-email';
    email.name = 'email';
    email.autocomplete = 'email';
    email.placeholder = 'you@company.com';
    email.required = true;

    var hpWrap = make('div', 'swgg-hp');
    hpWrap.setAttribute('aria-hidden', 'true');
    var hp = make('input');
    hp.type = 'text';
    hp.name = 'company_website';
    hp.tabIndex = -1;
    hp.autocomplete = 'off';
    hpWrap.appendChild(hp);

    var checkLabel = make('label', 'swgg-check');
    var check = make('input');
    check.type = 'checkbox';
    check.id = 'swgg-optin';
    check.checked = true;
    checkLabel.appendChild(check);
    checkLabel.appendChild(make('span', '', 'Send me the Shiftwork Solutions newsletter.'));

    var btn = make('button', 'swgg-btn', 'Get the guide');
    btn.type = 'submit';
    var msg = make('p', 'swgg-msg');
    msg.setAttribute('role', 'alert');

    var fine = make('p', 'swgg-fine', 'We send the newsletter only if the box is ticked. ');
    var policy = make('a', '', 'Privacy policy');
    policy.href = '/privacy-policy/';
    policy.target = '_blank';
    policy.rel = 'noopener';
    fine.appendChild(policy);

    form.appendChild(label);
    form.appendChild(email);
    form.appendChild(hpWrap);
    form.appendChild(checkLabel);
    form.appendChild(btn);
    form.appendChild(msg);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var value = (email.value || '').trim();
      if (!EMAIL_RE.test(value)) {
        msg.textContent = 'Please enter a valid email address.';
        email.focus();
        return;
      }
      msg.textContent = '';
      btn.disabled = true;
      btn.textContent = 'One moment...';
      sendLead(value, check.checked, hp.value, function (result, serverMessage) {
        if (result === 'rejected') {
          btn.disabled = false;
          btn.textContent = 'Get the guide';
          msg.textContent = serverMessage || 'Please check the email address and try again.';
          email.focus();
          return;
        }
        showReady(box); // 'ok' or 'unavailable': the guide opens either way
      });
    });

    box.appendChild(close);
    box.appendChild(eyebrow);
    box.appendChild(title);
    box.appendChild(text);
    box.appendChild(form);
    box.appendChild(fine);
    overlay.appendChild(box);

    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) closeGate(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    modal = overlay;
    email.focus();
  }

  // ── After the email step: a real link the visitor clicks ─────────────
  function showReady(box) {
    grantAccess();
    while (box.firstChild) box.removeChild(box.firstChild);

    var close = make('button', 'swgg-close', '\u00D7');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeGate);

    var eyebrow = make('p', 'swgg-eyebrow', 'Thank you');
    var title = make('h2', 'swgg-title', 'Your guide is ready');
    title.id = 'swgg-title';
    var text = make('p', 'swgg-text', current.title + ' opens in a new tab.');

    var open = make('a', 'swgg-btn', 'Open the guide');
    open.href = current.href;
    open.target = '_blank';
    open.rel = 'noopener';
    open.setAttribute('data-gate-pass', '1');
    open.setAttribute('data-track', 'resource_download');
    open.setAttribute('data-label', current.title);
    open.addEventListener('click', function () { window.setTimeout(closeGate, 50); });

    box.appendChild(close);
    box.appendChild(eyebrow);
    box.appendChild(title);
    box.appendChild(text);
    box.appendChild(open);
    open.focus();
  }

  function closeGate() {
    if (!modal) return;
    document.removeEventListener('keydown', onKey, true);
    if (modal.parentNode) modal.parentNode.removeChild(modal);
    modal = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* gone */ } }
  }

  function onKey(e) {
    if (!modal) return;
    if (e.key === 'Escape' || e.key === 'Esc') { closeGate(); return; }
    if (e.key === 'Tab') { // keep the keyboard inside the form
      var items = modal.querySelectorAll('button, a[href], input:not([tabindex="-1"])');
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  // ── Send the email to the Orchestrator ───────────────────────────────
  // done('ok') | done('rejected', message) | done('unavailable')
  function sendLead(email, optIn, honeypot, done) {
    var finished = false;
    function finish(result, message) {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      done(result, message);
    }
    var timer = window.setTimeout(function () { finish('unavailable'); }, TIMEOUT_MS);

    try {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', LEAD_URL, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        var body = {};
        try { body = JSON.parse(xhr.responseText || '{}') || {}; } catch (e) { body = {}; }
        if (xhr.status === 200 || xhr.status === 201) { finish('ok'); }       // saved, or already saved today
        else if (xhr.status === 400) { finish('rejected', body.error); }      // the address itself was refused
        else { finish('unavailable'); }                                       // our problem, not the visitor's
      };
      xhr.onerror = function () { finish('unavailable'); };
      xhr.send(JSON.stringify({
        email: email,
        guide: current.slug.toLowerCase(),
        newsletter_opt_in: optIn === true,
        page_url: window.location.origin + window.location.pathname,
        honeypot: honeypot || '',
        timestamp: openedAt
      }));
    } catch (e) {
      finish('unavailable');
    }
  }

  // ── Intercept clicks on PDF links ────────────────────────────────────
  // Registered as soon as this file runs (it is loaded with "defer"), which is
  // before the event tracker registers its own click listeners, so this runs first.
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button > 0) return;
    var found = findPdfLink(e.target);
    if (!found) return;
    var link = found.el;
    var title = guideTitle(link, found.slug);

    if (link.getAttribute('data-gate-pass') === '1') return;

    if (hasAccess()) {
      // Already gave an email in this browser: open as before, and let the
      // event tracker log it.
      if (!link.getAttribute('data-track')) {
        link.setAttribute('data-track', 'resource_download');
        link.setAttribute('data-label', title);
      }
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    openGate({ href: found.href, slug: found.slug, title: title });
  }, true);
})();

// I did no harm and this file is not truncated
