// BeaconStep Companion Pages Runtime (S2-FE-01A, Ruling S2-4)
// Externalized vanilla JS (< 4 KB) keeping strict CSP script-src 'self'.
// Zero browser storage APIs and zero raw caller identifiers.

(function () {
  var dataEl = document.querySelector('script[type="application/json"]');
  var copy = dataEl ? JSON.parse(dataEl.textContent || "{}") : {};
  var lang = "en";
  var lastStatusKey = "";

  var toggle = document.getElementById("lang-toggle");
  var nav = document.getElementById("primary-nav");
  var startBtn = document.getElementById("delete-start-btn");
  var panel = document.getElementById("delete-confirm-panel");
  var confirmHeading = document.getElementById("delete-confirm-heading");
  var cancelBtn = document.getElementById("delete-cancel-btn");
  var form = document.getElementById("delete-notes-form");
  var tokenInput = document.getElementById("delete-token");
  var statusEl = document.getElementById("delete-status");
  var listEl = document.getElementById("milestone-list");

  function dict() {
    return copy[lang] || copy.en || {};
  }

  function announce(key, chipClass) {
    lastStatusKey = key;
    if (!statusEl) return;
    statusEl.className = chipClass ? "status-chip " + chipClass : "status-region";
    statusEl.textContent = dict()[key] || "";
  }

  function applyLang(nextLang) {
    lang = nextLang;
    var d = dict();
    document.documentElement.lang = lang;
    document.title = d.pageTitle || document.title;
    if (nav && d.navLabel) nav.setAttribute("aria-label", d.navLabel);
    if (toggle && d.langToggleAria) toggle.setAttribute("aria-label", d.langToggleAria);

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i += 1) {
      var key = nodes[i].getAttribute("data-i18n");
      if (key && Object.prototype.hasOwnProperty.call(d, key)) {
        nodes[i].textContent = d[key];
      }
    }

    var ariaNodes = document.querySelectorAll("[data-i18n-aria]");
    for (var j = 0; j < ariaNodes.length; j += 1) {
      var ariaKey = ariaNodes[j].getAttribute("data-i18n-aria");
      if (ariaKey && Object.prototype.hasOwnProperty.call(d, ariaKey)) {
        ariaNodes[j].setAttribute("aria-label", d[ariaKey]);
      }
    }

    if (lastStatusKey && statusEl) {
      statusEl.textContent = d[lastStatusKey] || "";
    }
  }

  if (toggle) {
    toggle.addEventListener("click", function () {
      applyLang(lang === "en" ? "es" : "en");
    });
  }

  if (startBtn && panel) {
    startBtn.addEventListener("click", function () {
      panel.hidden = false;
      startBtn.setAttribute("aria-expanded", "true");
      if (confirmHeading) confirmHeading.focus();
    });
  }

  if (cancelBtn && panel && startBtn) {
    cancelBtn.addEventListener("click", function () {
      panel.hidden = true;
      startBtn.setAttribute("aria-expanded", "false");
      announce("deleteCancelled", "status-info");
      startBtn.focus();
    });
  }

  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var token = tokenInput ? tokenInput.value.trim() : "";
      if (!token) {
        announce("deleteError", "status-warning");
        return;
      }
      announce("deleteSubmitting", "status-info");
      fetch("/api/notes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token }),
      })
        .then(function (res) {
          if (!res.ok) throw new Error("delete_failed");
          if (panel) panel.hidden = true;
          if (startBtn) startBtn.setAttribute("aria-expanded", "false");
          if (tokenInput) tokenInput.value = "";
          if (listEl) listEl.hidden = true;
          announce("deleteSuccess", "status-confirmed");
        })
        .catch(function () {
          announce("deleteError", "status-warning");
        });
    });
  }
})();
