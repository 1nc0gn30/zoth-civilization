'use strict';
/**
 * civics_clipboard.js — snapshot copy with graceful fallback.
 * Pure-ish: takes injected {navigator, document} so it is unit-testable in Node.
 * Priority: async Clipboard API -> legacy execCommand('copy') -> honest failure.
 * Returns {ok:boolean, status:string, chars?:number}.
 */
function copySnapshotText(text, env) {
  const nav = (env && env.navigator) || (typeof navigator !== 'undefined' ? navigator : null);
  const doc = (env && env.document) || (typeof document !== 'undefined' ? document : null);
  function legacyCopy() {
    if (!doc || !doc.execCommand) return { ok: false, status: 'clipboard unavailable in this browser' };
    try {
      const ta = doc.createElement('textarea');
      ta.setAttribute('readonly', '');
      ta.value = text;
      doc.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      const ok = doc.execCommand('copy');
      doc.body.removeChild(ta);
      if (!ok) return { ok: false, status: 'clipboard unavailable in this browser' };
      return { ok: true, status: 'snapshot copied · ' + text.length + ' chars · paste anywhere, nothing uploaded', chars: text.length };
    } catch (e) {
      return { ok: false, status: 'clipboard unavailable in this browser' };
    }
  }
  if (nav && nav.clipboard && nav.clipboard.writeText) {
    // async path; rejection must fall through to the legacy path, never dead-end
    return nav.clipboard.writeText(text).then(
      function () { return { ok: true, status: 'snapshot copied · ' + text.length + ' chars · paste anywhere, nothing uploaded', chars: text.length }; },
      function () { return legacyCopy(); }
    );
  }
  return Promise.resolve(legacyCopy());
}

if (typeof module !== 'undefined' && module.exports) module.exports = { copySnapshotText };
