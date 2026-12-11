/* AIMEB members area – password-locked pages.
   The members data is stored in assets/members/vault.json, encrypted with
   AES-256-GCM. The key is derived from the lab password with PBKDF2-SHA-256
   (600,000 rounds, random salt). Everything happens in the browser with the
   built-in Web Crypto API: no external services. The derived key (never the
   password) is kept in sessionStorage for this tab, or in localStorage when
   "Keep me signed in" is ticked. Signing out removes it. */
(function () {
  'use strict';
  var KEY = 'aimeb-members-key';
  var ME = 'aimeb-members-me';
  var body = document.body;
  var mode = body.getAttribute('data-members');
  var VAULT_URL = body.getAttribute('data-vault');
  var SIGNIN = body.getAttribute('data-signin');
  var HOME = body.getAttribute('data-home');
  var ADMIN = body.getAttribute('data-admin');
  if (!mode) return;

  /* ---------- small helpers ---------- */
  function getSaved() {
    var raw = null, where = null;
    try { raw = sessionStorage.getItem(KEY); where = raw ? 'session' : null; } catch (e) {}
    if (!raw) { try { raw = localStorage.getItem(KEY); where = raw ? 'device' : null; } catch (e) {} }
    if (!raw) return null;
    try {
      var o = JSON.parse(raw);
      if (o && typeof o.k === 'string' && typeof o.s === 'string') {
        o.where = where;
        return o;
      }
    } catch (e) {}
    return null;
  }
  function save(obj, remember) {
    var s = JSON.stringify(obj);
    clearSaved();
    try { (remember ? localStorage : sessionStorage).setItem(KEY, s); return true; } catch (e) { return false; }
  }
  function clearSaved() {
    try { sessionStorage.removeItem(KEY); } catch (e) {}
    try { localStorage.removeItem(KEY); } catch (e) {}
  }
  function b64ToBytes(b64) { var s = atob(b64), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function bytesToB64(bytes) { var s = ''; bytes = new Uint8Array(bytes); for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (attrs[k] === null || attrs[k] === undefined || attrs[k] === false) return;
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function safeUrl(u) { return (typeof u === 'string' && /^https?:\/\//i.test(u)) ? u : null; }
  function mailto(to, subject, lines) {
    return 'mailto:' + encodeURIComponent(to).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(lines.join('\n'));
  }
  function orcidValid(id) {
    if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(id)) return false;
    var d = id.replace(/-/g, ''), total = 0;
    for (var i = 0; i < 15; i++) total = (total + +d[i]) * 2;
    var r = (12 - total % 11) % 11;
    return d[15] === (r === 10 ? 'X' : String(r));
  }
  function fmtDate(s) {
    if (!s) return '';
    var m = String(s).match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
    if (!m) return String(s);
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    if (m[3]) return (+m[3]) + ' ' + months[+m[2] - 1] + ' ' + m[1];
    if (m[2]) return months[+m[2] - 1] + ' ' + m[1];
    return m[1];
  }

  /* ---------- crypto ---------- */
  function fetchVault() {
    return fetch(VAULT_URL, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('vault-missing');
      return r.json();
    }).catch(function () {
      throw new Error('vault-missing');
    });
  }
  function returnToMembers(next) {
    if (next) {
      try {
        var url = new URL(next, location.origin);
        if (url.origin === location.origin && url.pathname.startsWith(SIGNIN) && url.pathname !== SIGNIN) return url.href;
      } catch (e) {}
    }
    return HOME;
  }
  function deriveRawKey(password, vault) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', hash: 'SHA-256', salt: b64ToBytes(vault.salt), iterations: vault.iterations },
        base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
    }).then(function (k) { return crypto.subtle.exportKey('raw', k); });
  }
  function decryptWithRaw(raw, vault) {
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']).then(function (k) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(vault.iv) }, k, b64ToBytes(vault.data));
    }).then(function (plain) { return JSON.parse(new TextDecoder().decode(plain)); });
  }

  /* ---------- sign-out (all pages) ---------- */
  window.addEventListener('pagehide', function () {
    var content = document.querySelector('[data-members-content]');
    if (content) content.hidden = true;
  });
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) location.reload();
  });
  window.addEventListener('storage', function (event) {
    if (event.key === KEY || event.key === null) location.reload();
  });
  document.querySelectorAll('[data-signout]').forEach(function (b) {
    b.addEventListener('click', function () { clearSaved(); location.href = SIGNIN + '?signedout=1'; });
  });
  document.querySelectorAll('[data-forget]').forEach(function (b) {
    b.addEventListener('click', function () {
      clearSaved();
      try { localStorage.removeItem(ME); } catch (e) {}
      location.href = SIGNIN + '?signedout=1';
    });
  });

  if (mode === 'signin') return signinPage();
  return protectedPage();

  /* ---------- sign-in page ---------- */
  function signinPage() {
    var form = document.querySelector('[data-signin-form]');
    var msg = document.querySelector('[data-signin-msg]');
    var done = document.querySelector('[data-signed-in]');
    var params = new URLSearchParams(location.search);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var pw = form.password.value;
      var btn = form.querySelector('button[type="submit"]');
      btn.disabled = true; msg.textContent = 'Unlocking…';
      var vaultP = fetchVault();
      vaultP.then(function (vault) {
        return deriveRawKey(pw, vault).then(function (raw) {
          return decryptWithRaw(raw, vault).then(function () {
            if (!save({ k: bytesToB64(raw), s: vault.salt, t: Date.now() }, form.remember.checked)) {
              btn.disabled = false;
              msg.textContent = 'Allow browser storage for this site to stay signed in.';
              return;
            }
            form.password.value = '';
            location.replace(returnToMembers(params.get('next')));
          });
        });
      }).catch(function (err) {
        btn.disabled = false;
        msg.textContent = (err && err.message === 'vault-missing')
          ? 'The members data could not be loaded. Please try again later.'
          : 'That password didn’t work. Check it and try again.';
        form.password.select();
      });
    });
    if (window.crypto && crypto.subtle) {
      done.hidden = !getSaved();
      form.hidden = !done.hidden;
      msg.textContent = params.get('expired') ? 'The members data has changed. Please log in again.'
        : params.get('signedout') ? 'You have been signed out.' : '';
    }

    var rq = document.querySelector('[data-request-form]');
    if (rq) {
      var domains = (rq.getAttribute('data-domains') || '').split(/\s+/).filter(Boolean);
      var hint = rq.querySelector('[data-domain-hint]');
      rq.email.addEventListener('input', function () {
        var v = rq.email.value.trim().toLowerCase(), at = v.lastIndexOf('@');
        if (at < 1 || at === v.length - 1) { hint.textContent = ''; return; }
        var dom = v.slice(at + 1);
        var ok = domains.some(function (d) { return dom === d || dom.slice(-(d.length + 1)) === '.' + d; });
        hint.textContent = ok ? 'This is an authorised address: the administrator can approve it straight away.'
                              : 'Not on the authorised list: the administrator will check with the lab before approving.';
      });
      rq.addEventListener('submit', function (e) {
        e.preventDefault();
        location.href = mailto(ADMIN, 'AIMEB members: access request – ' + rq.name.value.trim(), [
          'Please give me access to the AIMEB members area.', '',
          'Name: ' + rq.name.value.trim(),
          'Email: ' + rq.email.value.trim(),
          'Affiliation: ' + rq.affiliation.value.trim(),
          'ORCID iD: ' + rq.orcid.value.trim(),
          '', 'Reason: ' + rq.reason.value.trim()
        ]);
      });
      rq.hidden = false;
    }
  }

  /* ---------- protected pages ---------- */
  function protectedPage() {
    var status = document.querySelector('[data-members-status]');
    var content = document.querySelector('[data-members-content]');
    var saved = getSaved();
    var here = location.pathname + location.search + location.hash;
    if (!saved) { location.replace(SIGNIN + '?next=' + encodeURIComponent(here)); return; }
    fetchVault().then(function (vault) {
      if (saved.s && saved.s !== vault.salt) throw new Error('rotated');
      return decryptWithRaw(b64ToBytes(saved.k), vault);
    }).then(function (data) {
      if (!getSaved()) { location.replace(SIGNIN); return; }
      render(data, saved);
      status.hidden = true;
      content.hidden = false;
      if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
      if (typeof window.fitJustify === 'function') window.fitJustify();
    }).catch(function (err) {
      if (err.message !== 'rotated' && err.name !== 'OperationError' && err.name !== 'InvalidCharacterError' && err.name !== 'DataError') {
        status.textContent = 'The members data could not be loaded. Please reload to try again.';
        return;
      }
      clearSaved();
      location.replace(SIGNIN + '?expired=1&next=' + encodeURIComponent(here));
    });
  }

  function render(data, saved) {
    var upd = document.querySelector('[data-updated]');
    if (upd && data.updated) upd.textContent = 'Updated ' + fmtDate(data.updated) + '.';
    document.querySelectorAll('[data-render]').forEach(function (box) {
      var kind = box.getAttribute('data-render');
      if (kind === 'projects-compact') renderProjects(box, data.projects || [], true);
      if (kind === 'projects-full') renderProjects(box, data.projects || [], false);
      if (kind === 'papers') renderPapers(box, data.papers || []);
      if (kind === 'researchers') renderResearchers(box, data.researchers || []);
    });
    if (document.querySelector('[data-me-select]')) renderAccount(data, saved);
  }

  function linkButtons(item) {
    var p = el('p', { class: 'members-links' });
    var o = safeUrl(item.overleaf), g = safeUrl(item.github);
    if (o) p.appendChild(el('a', { class: 'btn btn-small', href: o, target: '_blank', rel: 'noopener', text: 'Overleaf' }));
    if (g) p.appendChild(el('a', { class: 'btn btn-small btn-outline', href: g, target: '_blank', rel: 'noopener', text: 'GitHub' }));
    (item.links || []).forEach(function (l) {
      var u = safeUrl(l && l.url);
      if (u) p.appendChild(el('a', { class: 'btn btn-small btn-outline', href: u, target: '_blank', rel: 'noopener', text: l.label || 'Link' }));
    });
    if (!o) p.appendChild(el('span', { class: 'small muted', text: 'No Overleaf link yet' }));
    return p;
  }
  function statusBadge(text) {
    var t = String(text || '');
    var cls = /review/i.test(t) ? 'badge-under-review' : /prep|draft|progress/i.test(t) ? 'badge-in-preparation'
      : /accept|publish/i.test(t) ? 'badge-active' : 'badge-concept';
    return el('span', { class: 'badge ' + cls, text: t || 'In progress' });
  }
  function renderProjects(box, list, compact) {
    box.textContent = '';
    if (!list.length) { box.appendChild(el('p', { class: 'empty-state', text: 'No projects listed yet.' })); return; }
    list.forEach(function (pr) {
      var card = el(compact ? 'div' : 'article', { class: compact ? 'card' : 'project' }, [
        statusBadge(pr.status),
        el('h3', { text: pr.title || 'Untitled project' }),
        pr.stage ? el('p', { class: 'small muted', text: pr.stage }) : null,
        !compact && pr.summary ? el('p', { text: pr.summary }) : null,
        pr.people && pr.people.length ? el('p', { class: 'small', text: 'People: ' + pr.people.join(', ') }) : null,
        linkButtons(pr)
      ]);
      box.appendChild(card);
    });
  }
  function renderPapers(box, list) {
    box.textContent = '';
    var labels = { 'under-review': 'Under Review', accepted: 'Accepted', published: 'Published' };
    if (!list.length) { box.appendChild(el('p', { class: 'empty-state', text: 'No papers listed yet.' })); return; }
    list.slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); }).forEach(function (pa) {
      var st = pa.status || 'under-review';
      var doi = pa.doi ? el('a', { href: 'https://doi.org/' + pa.doi, target: '_blank', rel: 'noopener', text: 'DOI: ' + pa.doi }) : null;
      box.appendChild(el('article', { class: 'output paper', 'data-status': st }, [
        el('div', { class: 'output-meta' }, [
          el('span', { class: 'badge ' + (st === 'under-review' ? 'badge-under-review' : 'badge-active'), text: labels[st] || st }),
          pa.date ? el('time', { datetime: pa.date, text: fmtDate(pa.date) }) : null
        ]),
        el('h3', { text: pa.title || '' }),
        el('p', { class: 'small', text: [pa.authors, pa.journal].filter(Boolean).join(' · ') }),
        doi ? el('p', { class: 'output-links' }, [doi]) : null,
        linkButtons(pa)
      ]));
    });
    var bar = document.querySelector('.paper-filter');
    if (bar) bar.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      bar.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      box.querySelectorAll('.paper').forEach(function (p) {
        p.hidden = !(b.dataset.status === 'all' || p.dataset.status === b.dataset.status);
      });
    });
  }
  function renderResearchers(box, list) {
    box.textContent = '';
    list.forEach(function (r) {
      var emails = [];
      if (r.email) emails.push(r.email);
      (r.secondary_emails || []).forEach(function (s) { if (s && s.address) emails.push(s.address); });
      var info = el('div', null, [
        el('h3', { text: r.name || '' }),
        r.role ? el('p', { class: 'role', text: r.role }) : null,
        (r.affiliations || []).length ? el('p', { class: 'small affil' }, (r.affiliations || []).map(function (a) { return el('span', { text: a }); })) : null
      ]);
      var contact = el('p', { class: 'person-links' });
      emails.forEach(function (m) { contact.appendChild(el('a', { href: 'mailto:' + m, text: m })); });
      if (!emails.length) contact.appendChild(el('span', { class: 'small muted', text: 'Email not shown' }));
      if (r.phone) contact.appendChild(el('span', { class: 'small', text: r.phone }));
      if (r.orcid) contact.appendChild(el('a', { href: 'https://orcid.org/' + r.orcid, target: '_blank', rel: 'noopener', text: 'ORCID' }));
      info.appendChild(contact);
      box.appendChild(el('li', { class: 'person' }, [el('span', { class: 'avatar', 'aria-hidden': 'true', text: r.initials || '' }), info]));
    });
  }

  function renderAccount(data, saved) {
    var sel = document.querySelector('[data-me-select]');
    var details = document.querySelector('[data-me-details]');
    var form = document.querySelector('[data-change-form]');
    var people = data.researchers || [];
    var admin = data.admin_email || ADMIN;
    people.forEach(function (r, i) { sel.appendChild(el('option', { value: String(i), text: r.name })); });
    var me = null;
    try { me = localStorage.getItem(ME); } catch (e) {}
    if (me !== null && people[+me]) sel.value = me;

    function show() {
      details.textContent = '';
      form.reset();
      form.querySelector('[data-orcid-hint]').textContent = '';
      var r = people[+sel.value];
      form.hidden = !r || sel.value === '';
      if (!r || sel.value === '') {
        try { localStorage.removeItem(ME); } catch (e) {}
        return;
      }
      try { localStorage.setItem(ME, sel.value); } catch (e) {}
      var rows = [
        ['Name', r.name], ['Role', r.role || '–'],
        ['Affiliations', (r.affiliations || []).join('; ') || '–'],
        ['ORCID iD', r.orcid || 'Not added'],
        ['Main email', r.email || 'Hidden from lab members'],
        ['Secondary emails', (r.secondary_emails || []).map(function (s) { return s.address; }).join(', ') || 'None shown to lab members']
      ];
      var dl = el('dl', { class: 'details side-card' });
      rows.forEach(function (row) { dl.appendChild(el('dt', { text: row[0] })); dl.appendChild(el('dd', { text: row[1] })); });
      details.appendChild(dl);
      form.orcid.value = r.orcid || '';
    }
    sel.addEventListener('change', show);
    show();

    var hint = document.querySelector('[data-orcid-hint]');
    form.orcid.addEventListener('input', function () {
      var v = form.orcid.value.trim();
      hint.textContent = !v ? '' : orcidValid(v) ? 'Valid ORCID iD.' : 'Not a valid ORCID iD yet (format 0000-0000-0000-0000; the last character is a check digit).';
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var r = people[+sel.value]; if (!r) return;
      var v = form.orcid.value.trim();
      if (v && !orcidValid(v)) { hint.textContent = 'Please check the ORCID iD before sending.'; form.orcid.focus(); return; }
      var vis = form.querySelector('input[name="visible"]:checked').value;
      location.href = mailto(admin, 'AIMEB members: profile change for ' + r.name, [
        'Please update my members-area profile.', '',
        'Name: ' + r.name,
        'ORCID iD: ' + (v && v !== r.orcid ? v : '(no change)'),
        'Add secondary email: ' + (form.secondary.value.trim() || '(none)'),
        'Show my emails to lab members: ' + (vis === 'yes' ? 'Yes' : vis === 'no' ? 'No' : '(no change)'),
        'Other changes: ' + (form.other.value.trim() || '(none)'),
        '', 'I am sending this from the email address on my profile.'
      ]);
    });

    var info = document.querySelector('[data-session-info]');
    if (info) info.textContent = saved.where === 'device'
      ? 'You stay signed in on this device until you sign out.'
      : 'You are signed in until you close this tab.';
    var rep = document.querySelector('[data-report-link]');
    if (rep) rep.setAttribute('href', mailto(admin, 'AIMEB members: please change the lab password', [
      'I think the members-area password may have been lost or shared.', '', 'Details: '
    ]));
  }
})();
