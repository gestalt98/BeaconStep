// BeaconStep Companion Runtime (S2-FE-01A, S3-FE-01; CSP script-src 'self', zero storage)
(() => {
const D = document, $ = (id) => D.getElementById(id), q = (s, r = D) => r.querySelectorAll(s);
const copy = JSON.parse(D.querySelector('script[type="application/json"]')?.textContent || "{}");
let lang = "en", sKey = "";
const tg = $("lang-toggle"), nav = $("primary-nav"), stBtn = $("delete-start-btn");
const pan = $("delete-confirm-panel"), hd = $("delete-confirm-heading");
const can = $("delete-cancel-btn"), fm = $("delete-notes-form");
const inp = $("delete-token"), st = $("delete-status");
const lst = $("milestone-list"), prt = $("print-checklist-btn");
const W = "status-warning", I = "status-info", AL = "aria-label", EX = "aria-expanded";
const on = (n, ev, fn) => n?.addEventListener(ev, fn), sa = (n, a, v) => n && v && n.setAttribute(a, v);
const d = () => copy[lang] || copy.en || {};
const msg = (k, c) => {
  sKey = k;
  if (!st) return;
  st.className = c ? `status-chip ${c}` : "status-region";
  st.textContent = d()[k] || "";
};
const post = (u, token) => fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: token }) });
const err = (s) => msg(s === 410 ? "deleteExpired" : s === 403 ? "deleteInvalid" : "deleteError", W);
const setLang = (next, sync) => {
  lang = next === "es" ? "es" : "en";
  const t = d();
  document.documentElement.lang = lang;
  D.title = t.pageTitle || D.title;
  sa(nav, AL, t.navLabel);
  sa(tg, AL, t.langToggleAria);
  q("[data-i18n]").forEach((n) => { const v = t[n.dataset.i18n]; if (v) n.textContent = v; });
  q("[data-i18n-aria]").forEach((n) => sa(n, AL, t[n.dataset.i18nAria]));
  if (sKey && st) st.textContent = t[sKey] || "";
  q('a[href^="/steps"],a[href^="/notes"],a[href^="/privacy"]').forEach((a) => {
    const [p, h] = (a.getAttribute("href") || "").split("#");
    a.setAttribute("href", `${p.split("?")[0]}${lang === "es" ? "?lang=es" : ""}${h ? `#${h}` : ""}`);
  });
  if (sync && history.replaceState) {
    const u = new URL(location.href);
    if (lang === "es") u.searchParams.set("lang", "es"); else u.searchParams.delete("lang");
    history.replaceState(null, "", u.pathname + u.search);
  }
};
const hide = (ann) => {
  if (!pan || pan.hidden) return;
  pan.hidden = true; sa(stBtn, EX, "false");
  if (ann) { stBtn?.focus(); msg("deleteCancelled", I); }
};
const m = (location.hash || "").match(/(?:^#|&)token=([^&]+)/);
if (m?.[1]) {
  const tok = decodeURIComponent(m[1]).trim();
  history.replaceState?.(null, "", location.pathname + location.search);
  if (tok) {
    if (inp) inp.value = tok;
    if (lst) post("/api/notes/summary", tok)
      .then((r) => (r.ok ? r.json() : (err(r.status), null)))
      .then((res) => {
        if (!res) return;
        const done = new Set((res.milestones || []).map((x) => x?.step));
        q("[data-milestone-step]", lst).forEach((c) => { c.hidden = !done.has(c.dataset.milestoneStep); });
        msg(done.size ? "summaryLoaded" : "summaryEmpty", I);
      }).catch(() => msg("deleteOffline", W));
  }
}
if (new URLSearchParams(location.search).get("lang") === "es") setLang("es", false);
on(tg, "click", () => setLang(lang === "en" ? "es" : "en", true));
on(prt, "click", () => print());
on(stBtn, "click", () => { if (pan) { pan.hidden = false; sa(stBtn, EX, "true"); hd?.focus(); } });
on(can, "click", () => hide(true));
on(D, "keydown", (e) => { if (e.key === "Escape") hide(true); });
on(fm, "submit", (e) => {
  e.preventDefault();
  const tok = inp?.value.trim() || "";
  if (!tok) return msg("deleteMissingToken", W);
  msg("deleteSubmitting", I);
  post("/api/notes/delete", tok).then((r) => {
    if (!r.ok) return err(r.status);
    hide(false); if (inp) inp.value = ""; if (lst) lst.hidden = true;
    msg("deleteSuccess", "status-confirmed");
  }).catch(() => msg("deleteOffline", W));
});
})();
