/* The site builder's picker inside the page preview (a sandboxed srcdoc frame that inherits the app's CSP, so no inline script).
 * A click selects the block under the pointer (the server marks blocks, rows and columns with data-bid in previews), the editor's
 * selection is outlined, and the page reopens where it was scrolled to. Start values come from <meta name="pghl-picker">. */
(function () {
  var m = document.querySelector('meta[name="pghl-picker"]');
  var y = m ? Number(m.getAttribute('data-y')) || 0 : 0;
  var sel = m ? m.getAttribute('data-sel') || '' : '';
  var cur = null;
  var hov = null;
  function q(id) {
    return id ? document.querySelector('[data-bid="' + String(id).replace(/[^A-Za-z0-9_-]/g, '') + '"]') : null;
  }
  function mark(id, go) {
    if (cur) cur.classList.remove('pghl-sel');
    cur = q(id);
    if (cur) {
      cur.classList.add('pghl-sel');
      if (go) {
        var r = cur.getBoundingClientRect();
        if (r.top < 0 || r.top > innerHeight - 40) cur.scrollIntoView({ block: 'center' });
      }
    }
  }
  function back() {
    if (y) scrollTo(0, y);
    mark(sel, false);
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', back) : back();
  addEventListener('load', function () {
    if (y) scrollTo(0, y);
  });
  addEventListener('message', function (e) {
    var d = e.data;
    if (d && d.pghl === 'sel') mark(d.id, d.scroll);
  });
  document.addEventListener(
    'click',
    function (e) {
      var el = e.target.closest && e.target.closest('[data-bid]');
      e.preventDefault();
      e.stopPropagation();
      if (el) parent.postMessage({ pghl: 'pick', id: el.getAttribute('data-bid') }, '*');
    },
    true,
  );
  document.addEventListener(
    'submit',
    function (e) {
      e.preventDefault();
    },
    true,
  );
  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest && e.target.closest('[data-bid]');
    if (hov && hov !== el) hov.classList.remove('pghl-hov');
    hov = el;
    if (el) el.classList.add('pghl-hov');
  });
  var tm;
  addEventListener(
    'scroll',
    function () {
      clearTimeout(tm);
      tm = setTimeout(function () {
        parent.postMessage({ pghl: 'scroll', y: scrollY }, '*');
      }, 80);
    },
    { passive: true },
  );
})();
