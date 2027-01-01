// SPDX-License-Identifier: GPL-3.0-only
// Mobile shell navigation and status chrome layered cleanly over the existing editor DOM.

const $ = id => document.getElementById(id);

export function initMobileUI() {
  const navButtons = Array.from(document.querySelectorAll("#mobile-nav [data-m-nav]"));
  const libSwitch = $("m-lib-switch");
  const subLibrary = $("m-sub-library");
  const subMemory = $("m-sub-memory");
  const stateEl = $("state");
  const dotEl = $("m-status-dot");
  const connectBtn = $("connect");
  const presetsSelect = $("live-presets");

  let currentView = "tone";
  let lastLibraryTab = "library";

  function setActiveNav(view) {
    currentView = view;
    document.body.dataset.mView = view;
    for (const btn of navButtons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.mNav === view));
    }
    const showLibSwitch = view === "library";
    if (libSwitch) libSwitch.hidden = !showLibSwitch;
    if (showLibSwitch) {
      subLibrary?.setAttribute("aria-selected", String(lastLibraryTab === "library"));
      subMemory?.setAttribute("aria-selected", String(lastLibraryTab === "memory"));
    }
  }

  function leaveCopilotIfOpen() {
    if (location.hash === "#copilot") {
      location.hash = "#sound";
    }
  }

  function navigate(view) {
    if (view === "scenes") {
      setActiveNav("scenes");
      if (location.hash !== "#copilot") location.hash = "#copilot";
      return;
    }
    leaveCopilotIfOpen();
    if (view === "tone") {
      setActiveNav("tone");
      $("tab-sound")?.click();
    } else if (view === "presets") {
      setActiveNav("presets");
      $("tab-sound")?.click();
    } else if (view === "library") {
      setActiveNav("library");
      $(lastLibraryTab === "memory" ? "tab-memory" : "tab-library")?.click();
    } else if (view === "advanced") {
      setActiveNav("advanced");
      $("tab-settings")?.click();
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  for (const btn of navButtons) {
    btn.addEventListener("click", () => navigate(btn.dataset.mNav));
  }

  $("m-open-stage")?.addEventListener("click", () => navigate("scenes"));
  $("m-preset-open")?.addEventListener("click", () => navigate("presets"));

  subLibrary?.addEventListener("click", () => {
    lastLibraryTab = "library";
    subLibrary.setAttribute("aria-selected", "true");
    subMemory?.setAttribute("aria-selected", "false");
    $("tab-library")?.click();
  });

  subMemory?.addEventListener("click", () => {
    lastLibraryTab = "memory";
    subMemory.setAttribute("aria-selected", "true");
    subLibrary?.setAttribute("aria-selected", "false");
    $("tab-memory")?.click();
  });

  function stepPreset(delta) {
    if (!presetsSelect || presetsSelect.disabled || !presetsSelect.options.length) return;
    const opts = Array.from(presetsSelect.options);
    const currentIndex = Math.max(0, presetsSelect.selectedIndex);
    const nextIndex = (currentIndex + delta + opts.length) % opts.length;
    if (nextIndex === presetsSelect.selectedIndex) return;
    presetsSelect.selectedIndex = nextIndex;
    presetsSelect.dispatchEvent(new Event("change", { bubbles: true }));
  }

  $("m-preset-prev")?.addEventListener("click", () => stepPreset(-1));
  $("m-preset-next")?.addEventListener("click", () => stepPreset(1));

  // Sync top bar connection dot & connect button style from #state text.
  function updateConnectionChrome() {
    if (!stateEl || !dotEl) return;
    const text = (stateEl.textContent || "").toLowerCase();
    let kind = "idle";
    if (/^ready\b|connected\b/.test(text) && !text.includes("disconnect")) {
      kind = "ok";
    } else if (/connecting|synchronizing|discovering|selecting|pairing|subscribing|identifying|checking|confirm|searching|reconnecting/.test(text)) {
      kind = "busy";
    } else if (/fail|error|denied|timed out|required|unavailable/.test(text)) {
      kind = "error";
    }
    dotEl.dataset.state = kind;
    if (connectBtn) {
      connectBtn.dataset.connected = String((connectBtn.textContent || "").trim() === "Disconnect");
    }
  }

  if (stateEl) {
    new MutationObserver(updateConnectionChrome).observe(stateEl, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }
  if (connectBtn) {
    new MutationObserver(updateConnectionChrome).observe(connectBtn, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }
  updateConnectionChrome();

  // Keep bottom nav synchronized when hash changes (e.g. clicking Edit inside Stage/Copilot).
  function syncFromHash() {
    const hash = location.hash;
    if (hash === "#copilot") {
      setActiveNav("scenes");
    } else if (hash === "#library") {
      lastLibraryTab = "library";
      setActiveNav("library");
    } else if (hash === "#memory") {
      lastLibraryTab = "memory";
      setActiveNav("library");
    } else if (hash === "#settings") {
      setActiveNav("advanced");
    } else if (hash === "#sound" && currentView === "scenes") {
      setActiveNav("tone");
    }
  }

  window.addEventListener("hashchange", syncFromHash);
  syncFromHash();
}
