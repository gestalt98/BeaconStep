// BeaconStep /notes Unified Single-PIN & Session Cookie Runtime (S7-AUTH-02, ADR-003)
// Dedicated external script for /notes only (keeps /scripts/companion.js <= 6 KB for all 7 public routes).
// Strictly CSP script-src 'self', zero browser storage, scrubs #a= immediately via history.replaceState.
(() => {
  const D = document;
  const $ = (id) => D.getElementById(id);
  const q = (s, r = D) => r.querySelectorAll(s);
  const copy = JSON.parse(D.querySelector('script[type="application/json"]')?.textContent || "{}");
  const authForm = $("notes-auth-form");
  const phoneInput = $("notes-phone-input");
  const pinInput = $("notes-pin-input");
  const authStatus = $("notes-auth-status");
  const signOutBtn = $("notes-signout-btn");
  const delForm = $("delete-notes-form");
  const delToken = $("delete-token");
  const delStatus = $("delete-status");
  const delPanel = $("delete-confirm-panel");
  const lst = $("milestone-list");
  let sessionActive = false;

  const getLang = () => (D.documentElement.lang === "es" ? "es" : "en");
  const t = () => copy[getLang()] || copy.en || {};

  const setAuthMsg = (key, cls) => {
    if (!authStatus) return;
    authStatus.className = cls ? `status-chip ${cls}` : "status-region";
    authStatus.textContent = t()[key] || "";
  };

  const applyMilestones = (milestones) => {
    if (!lst) return;
    lst.hidden = false;
    const done = new Set((milestones || []).map((m) => m && m.step));
    q("[data-milestone-step]", lst).forEach((chip) => {
      chip.hidden = !done.has(chip.dataset.milestoneStep);
    });
    setAuthMsg(done.size ? "summaryLoaded" : "summaryEmpty", "status-info");
  };

  const setSignedInState = (active) => {
    sessionActive = active;
    if (signOutBtn) signOutBtn.hidden = !active;
    if (authForm) authForm.hidden = active;
  };

  const postJson = (url, payload) =>
    fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

  // Immediately scrub single-use #a= auth link from URL fragment before exchanging
  const hash = location.hash || "";
  const authMatch = hash.match(/(?:^#|&)a=([^&]+)/);
  if (authMatch && authMatch[1]) {
    const code = decodeURIComponent(authMatch[1]).trim();
    if (history.replaceState) {
      history.replaceState(null, "", location.pathname + location.search);
    }
    if (code) {
      setAuthMsg("authSubmitting", "status-info");
      postJson("/api/notes/auth", { code })
        .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
        .then((data) => {
          setSignedInState(true);
          applyMilestones(data.milestones || []);
        })
        .catch((status) => {
          setAuthMsg(status === 410 ? "deleteExpired" : "authInvalid", "status-warning");
        });
    }
  }

  // Direct Single-PIN unlock form
  if (authForm) {
    authForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const phone = (phoneInput && phoneInput.value ? phoneInput.value : "").trim();
      const pin = (pinInput && pinInput.value ? pinInput.value : "").trim();
      if (!phone || !/^\d{6}$/.test(pin)) {
        setAuthMsg("authInvalidInput", "status-warning");
        return;
      }
      setAuthMsg("authSubmitting", "status-info");
      postJson("/api/notes/auth", { phone, pin })
        .then((res) => {
          if (res.ok) return res.json();
          return Promise.reject(res.status);
        })
        .then((data) => {
          if (pinInput) pinInput.value = "";
          setSignedInState(true);
          applyMilestones(data.milestones || []);
        })
        .catch((status) => {
          if (pinInput) pinInput.value = "";
          if (status === 429) {
            setAuthMsg("authLocked", "status-warning");
          } else if (status === 401 || status === 403) {
            setAuthMsg("authInvalid", "status-warning");
          } else {
            setAuthMsg("deleteOffline", "status-warning");
          }
        });
    });
  }

  // One-tap Sign Out (clears 15-minute cookie without deleting saved milestones)
  if (signOutBtn) {
    signOutBtn.addEventListener("click", () => {
      postJson("/api/notes/logout", {})
        .then(() => {
          setSignedInState(false);
          if (lst) {
            q("[data-milestone-step]", lst).forEach((chip) => {
              chip.hidden = true;
            });
          }
          setAuthMsg("signedOutMessage", "status-info");
        })
        .catch(() => setAuthMsg("deleteOffline", "status-warning"));
    });
  }

  // Intercept delete form when authenticated via session cookie (no #c= token needed)
  if (delForm) {
    delForm.addEventListener(
      "submit",
      (e) => {
        const hasToken = Boolean(delToken && delToken.value && delToken.value.trim().length > 0);
        if (!sessionActive || hasToken) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (delStatus) {
          delStatus.className = "status-chip status-info";
          delStatus.textContent = t().deleteSubmitting || "";
        }
        postJson("/api/notes/delete", {})
          .then((res) => {
            if (!res.ok) return Promise.reject(res.status);
            if (delPanel) delPanel.hidden = true;
            if (lst) lst.hidden = true;
            setSignedInState(false);
            if (delStatus) {
              delStatus.className = "status-chip status-confirmed";
              delStatus.textContent = t().deleteSuccess || "";
            }
          })
          .catch(() => {
            if (delStatus) {
              delStatus.className = "status-chip status-warning";
              delStatus.textContent = t().deleteError || "";
            }
          });
      },
      true,
    );
  }
})();
