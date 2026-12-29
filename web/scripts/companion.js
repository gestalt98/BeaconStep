// BeaconStep Companion Runtime (S4-A11Y-01b, Ruling S4-2; CSP script-src 'self', zero storage)
(() => {
const D = document, $ = (id) => D.getElementById(id), q = (s, r = D) => r.querySelectorAll(s);
const copy = JSON.parse(D.querySelector('script[type="application/json"]')?.textContent || "{}");
let lang = "en", theme = D.documentElement.dataset.theme === "light" ? "light" : "dark", sKey = "", cKey = "token", step = 0;
const doneS = new Set(), tg = $("lang-toggle"), thTg = $("theme-toggle"), nav = $("primary-nav");
const stBtn = $("delete-start-btn"), pan = $("delete-confirm-panel"), hd = $("delete-confirm-heading");
const can = $("delete-cancel-btn"), fm = $("delete-notes-form"), inp = $("delete-token"), st = $("delete-status");
const lst = $("milestone-list"), prt = $("print-checklist-btn");
const cards = [...q("[data-ledger-step]")], pBtn = $("step-prev-btn"), nBtn = $("step-next-btn"), dBtn = $("step-done-btn"), ctr = $("step-counter");
const W = "status-warning", I = "status-info", AL = "aria-label", EX = "aria-expanded", B = "/assets/brand/beaconstep-";
const RT = /^\/(?:$|steps|notes|privacy|terms|sms|help|how-it-works|about)(?:[/?#]|$)/;
const on = (n, ev, fn) => n?.addEventListener(ev, fn), sa = (n, a, v) => n && v && n.setAttribute(a, v);
const d = () => copy[lang] || copy.en || {};
const msg = (k, c) => { sKey = k; if (st) { st.className = c ? `status-chip ${c}` : "status-region"; st.textContent = d()[k] || ""; } };
const post = (u, val, k) => fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(k === "code" ? { code: val } : { token: val }) });
const err = (s) => msg(s === 410 ? "deleteExpired" : s === 403 ? "deleteInvalid" : "deleteError", W);
const sync = (push) => {
  const qs = []; if (lang === "es") qs.push("lang=es"); if (theme === "light") qs.push("theme=light");
  const qStr = qs.length ? `?${qs.join("&")}` : "";
  q("a[href]").forEach((a) => {
    const raw = a.getAttribute("href") || "";
    if (!RT.test(raw)) return;
    const [p, h] = raw.split("#");
    a.setAttribute("href", `${p.split("?")[0]}${qStr}${h ? `#${h}` : ""}`);
  });
  if (push && history.replaceState) {
    const u = new URL(location.href);
    lang === "es" ? u.searchParams.set("lang", "es") : u.searchParams.delete("lang");
    theme === "light" ? u.searchParams.set("theme", "light") : u.searchParams.delete("theme");
    history.replaceState(null, "", u.pathname + u.search);
  }
};
const setTheme = (next, push) => {
  theme = next === "light" ? "light" : "dark";
  D.documentElement.dataset.theme = theme;
  const t = d(), isL = theme === "light";
  q("[data-brand-lockup]").forEach((i) => i.setAttribute("src", `${B}lockup-${theme}.png`));
  q("[data-brand-seal]").forEach((i) => i.setAttribute("src", `${B}seal-${theme}.png`));
  if (thTg) {
    thTg.textContent = isL ? (t.themeDarkLabel || "Dark") : (t.themeLightLabel || "Light");
    sa(thTg, AL, isL ? (t.themeDarkAria || "Dark mode") : (t.themeLightAria || "Light mode"));
  }
  sync(push);
};
const draw = () => {
  if (!cards.length) return;
  const t = d(), ok = doneS.has(step);
  cards.forEach((c, i) => { c.hidden = i !== step; });
  if (ctr) ctr.textContent = `0${step + 1} / 0${cards.length}`;
  if (pBtn) pBtn.disabled = !step;
  if (nBtn) nBtn.disabled = step === cards.length - 1;
  if (dBtn) { dBtn.setAttribute("aria-pressed", ok ? "true" : "false"); dBtn.textContent = ok ? (t.completedChip || "Step done") : (t.markDoneButton || "Mark done"); }
};
const setLang = (next, push) => {
  lang = next === "es" ? "es" : "en";
  const t = d();
  document.documentElement.lang = lang;
  D.title = t.pageTitle || D.title;
  sa(nav, AL, t.navLabel); sa(tg, AL, t.langToggleAria);
  q("[data-i18n]").forEach((n) => { const v = t[n.dataset.i18n]; if (v) n.textContent = v; });
  q("[data-i18n-aria]").forEach((n) => sa(n, AL, t[n.dataset.i18nAria]));
  if (sKey && st) st.textContent = t[sKey] || "";
  setTheme(theme, push); draw();
};
const hide = (ann) => { if (!pan || pan.hidden) return; pan.hidden = true; sa(stBtn, EX, "false"); if (ann) { stBtn?.focus(); msg("deleteCancelled", I); } };
const hs = location.hash || "", cm = hs.match(/(?:^#|&)c=([^&]+)/), tm = hs.match(/(?:^#|&)token=([^&]+)/);
if (cm?.[1] || tm?.[1]) {
  cKey = cm?.[1] ? "code" : "token";
  const val = decodeURIComponent(cm?.[1] || tm?.[1] || "").trim();
  history.replaceState?.(null, "", location.pathname + location.search);
  if (val) {
    if (inp) inp.value = val;
    if (lst) post("/api/notes/summary", val, cKey).then((r) => (r.ok ? r.json() : (err(r.status), null))).then((res) => {
      if (!res) return;
      const done = new Set((res.milestones || []).map((x) => x?.step));
      q("[data-milestone-step]", lst).forEach((c) => { c.hidden = !done.has(c.dataset.milestoneStep); });
      msg(done.size ? "summaryLoaded" : "summaryEmpty", I);
    }).catch(() => msg("deleteOffline", W));
  }
}
const sp = new URLSearchParams(location.search);
if (sp.get("theme") === "light") theme = "light";
setLang(sp.get("lang") === "es" ? "es" : "en", false);
on(tg, "click", () => setLang(lang === "en" ? "es" : "en", true));
on(thTg, "click", () => setTheme(theme === "dark" ? "light" : "dark", true));
on(pBtn, "click", () => { if (step > 0) { step -= 1; draw(); } });
on(nBtn, "click", () => { if (step < cards.length - 1) { step += 1; draw(); } });
on(dBtn, "click", () => { doneS.has(step) ? doneS.delete(step) : doneS.add(step); draw(); });
on(prt, "click", () => print());
on(stBtn, "click", () => { if (pan) { pan.hidden = false; sa(stBtn, EX, "true"); hd?.focus(); } });
on(can, "click", () => hide(true));
on(D, "keydown", (e) => { if (e.key === "Escape") hide(true); });
on(fm, "submit", (e) => {
  e.preventDefault();
  const val = inp?.value.trim() || "";
  if (!val) return msg("deleteMissingToken", W);
  msg("deleteSubmitting", I);
  post("/api/notes/delete", val, cKey).then((r) => {
    if (!r.ok) return err(r.status);
    hide(false); if (inp) inp.value = ""; if (lst) lst.hidden = true;
    msg("deleteSuccess", "status-confirmed");
  }).catch(() => msg("deleteOffline", W));
});
})();
