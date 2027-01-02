// SPDX-License-Identifier: GPL-3.0-only
// Mobile shell navigation, preset cards, tap tempo, haptics, wake lock, and
// connection chrome layered cleanly over the existing editor DOM.

const $ = id => document.getElementById(id);

function vibrate(ms = 14) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Haptics are optional.
  }
}

export function initMobileUI() {
  const navButtons = Array.from(document.querySelectorAll("#mobile-nav [data-m-nav]"));
  const libSwitch = $("m-lib-switch");
  const subLibrary = $("m-sub-library");
  const subMemory = $("m-sub-memory");
  const stateEl = $("state");
  const dotEl = $("m-status-dot");
  const connectBtn = $("connect");
  const scanBtn = $("m-scan-new");
  const bleTip = $("m-ble-tip");
  const presetsSelect = $("live-presets");
  const presetList = $("m-preset-list");
  const presetSearch = $("preset-search");
  const bpmInput = $("live-bpm");
  const tapBtn = $("m-tap-tempo");

  let currentView = "tone";
  let lastLibraryTab = "library";
  let wakeLock = null;

  async function syncWakeLock() {
    if (!navigator.wakeLock) return;
    if (currentView === "scenes" && !document.hidden) {
      if (wakeLock) return;
      try {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
      } catch {
        // Native FLAG_KEEP_SCREEN_ON also keeps screen awake inside the APK.
      }
    } else if (wakeLock) {
      try { await wakeLock.release(); } catch {}
      wakeLock = null;
    }
  }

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
    syncWakeLock();
  }

  function leaveCopilotIfOpen() {
    if (location.hash === "#copilot") {
      location.hash = "#sound";
    }
  }

  function navigate(view) {
    vibrate(10);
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
      renderPresetCards();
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

  $("m-preset-open")?.addEventListener("click", () => navigate("presets"));

  subLibrary?.addEventListener("click", () => {
    vibrate(10);
    lastLibraryTab = "library";
    subLibrary.setAttribute("aria-selected", "true");
    subMemory?.setAttribute("aria-selected", "false");
    $("tab-library")?.click();
  });

  subMemory?.addEventListener("click", () => {
    vibrate(10);
    lastLibraryTab = "memory";
    subMemory.setAttribute("aria-selected", "true");
    subLibrary?.setAttribute("aria-selected", "false");
    $("tab-memory")?.click();
  });

  // Haptic feedback on Scene A-D pads and Stage controls.
  $("live-scenes")?.addEventListener("click", e => {
    if (e.target.closest("button:enabled")) vibrate(18);
  });
  for (const id of ["cp-scene-0", "cp-scene-1", "cp-scene-2", "cp-scene-3", "cp-prev", "cp-next", "cp-tuner"]) {
    $(id)?.addEventListener("click", () => vibrate(18));
  }

  // Scan button forces a fresh BLE scan instead of 1-tap reconnecting to the saved pedal.
  scanBtn?.addEventListener("click", () => {
    vibrate(10);
    globalThis.__computeBleControl?.setForceScan?.(true);
    connectBtn?.click();
  });

  function stepPreset(delta) {
    if (!presetsSelect || presetsSelect.disabled || !presetsSelect.options.length) return;
    const opts = Array.from(presetsSelect.options);
    const currentIndex = Math.max(0, presetsSelect.selectedIndex);
    const nextIndex = (currentIndex + delta + opts.length) % opts.length;
    if (nextIndex === presetsSelect.selectedIndex) return;
    vibrate(14);
    presetsSelect.selectedIndex = nextIndex;
    presetsSelect.dispatchEvent(new Event("change", { bubbles: true }));
    renderPresetCards();
  }

  $("m-preset-prev")?.addEventListener("click", () => stepPreset(-1));
  $("m-preset-next")?.addEventListener("click", () => stepPreset(1));

  // Touch-friendly Preset Cards synced cleanly from #live-presets.
  function renderPresetCards() {
    if (!presetList || !presetsSelect) return;
    const opts = Array.from(presetsSelect.options);
    if (!opts.length) {
      const empty = document.createElement("div");
      empty.className = "m-preset-empty";
      empty.textContent = "Connect your pedal to browse presets";
      presetList.replaceChildren(empty);
      return;
    }

    const query = (presetSearch?.value || "").trim().toLowerCase();
    const visible = opts.filter(o => !o.hidden && (!query || o.textContent.toLowerCase().includes(query)));
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "m-preset-empty";
      empty.textContent = "No matching presets";
      presetList.replaceChildren(empty);
      return;
    }

    const selectedVal = presetsSelect.value;
    const frag = document.createDocumentFragment();
    for (const opt of visible) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "m-preset-card";
      btn.setAttribute("role", "option");
      const isSelected = opt.value === selectedVal;
      btn.setAttribute("aria-selected", String(isSelected));
      if (isSelected) btn.dataset.selected = "true";

      const dot = document.createElement("span");
      dot.className = "m-preset-dot";
      if (opt.style.color) {
        dot.style.background = opt.style.color;
      }

      const rawText = (opt.textContent || "").trim();
      const match = /^(\d{2})\s+(.*)$/.exec(rawText);
      const num = document.createElement("span");
      num.className = "m-preset-num";
      num.textContent = match ? match[1] : String(opt.value).padStart(2, "0");

      const name = document.createElement("span");
      name.className = "m-preset-name";
      name.textContent = match ? match[2] : rawText;

      btn.append(dot, num, name);
      btn.addEventListener("click", () => {
        if (presetsSelect.disabled) return;
        vibrate(14);
        presetsSelect.value = opt.value;
        presetsSelect.dispatchEvent(new Event("change", { bubbles: true }));
        renderPresetCards();
      });
      frag.appendChild(btn);
    }
    presetList.replaceChildren(frag);
  }

  if (presetsSelect) {
    new MutationObserver(renderPresetCards).observe(presetsSelect, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "hidden", "selected", "disabled"]
    });
    presetsSelect.addEventListener("change", renderPresetCards);
  }
  presetSearch?.addEventListener("input", renderPresetCards);
  renderPresetCards();

  // Tap Tempo (averages up to last 4 intervals, resets after 2.2 s pause).
  let taps = [];
  function syncTapDisabled() {
    if (tapBtn && bpmInput) {
      tapBtn.disabled = bpmInput.disabled;
    }
  }
  tapBtn?.addEventListener("click", () => {
    if (!bpmInput || bpmInput.disabled) return;
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2200) taps = [];
    taps.push(now);
    if (taps.length > 5) taps.shift();
    vibrate(10);
    tapBtn.classList.remove("is-tapped");
    void tapBtn.offsetWidth;
    tapBtn.classList.add("is-tapped");
    if (taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < taps.length; i++) sum += taps[i] - taps[i - 1];
      const avg = sum / (taps.length - 1);
      const bpm = Math.max(30, Math.min(250, Math.round(60000 / avg)));
      bpmInput.value = String(bpm);
      bpmInput.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  if (bpmInput) {
    const liveControls = $("live-controls");
    if (liveControls) {
      new MutationObserver(syncTapDisabled).observe(liveControls, {
        attributes: true,
        attributeFilter: ["disabled"]
      });
    }
    syncTapDisabled();
  }

  // Sync top bar connection dot, Connect button, Scan button, and BLE tip banner.
  function updateConnectionChrome() {
    if (!stateEl || !dotEl) return;
    const text = (stateEl.textContent || "").toLowerCase();
    const isConnected = (connectBtn?.textContent || "").trim() === "Disconnect";
    let kind = "idle";
    if (isConnected || (/^ready\b|connected\b/.test(text) && !text.includes("disconnect"))) {
      kind = "ok";
    } else if (/connecting|synchronizing|discovering|selecting|pairing|subscribing|identifying|checking|confirm|searching|reconnecting/.test(text)) {
      kind = "busy";
    } else if (/fail|error|denied|timed out|required|unavailable/.test(text)) {
      kind = "error";
    }
    dotEl.dataset.state = kind;
    if (connectBtn) {
      connectBtn.dataset.connected = String(isConnected);
    }
    if (bleTip) {
      bleTip.hidden = isConnected;
    }
    if (scanBtn) {
      const hasSaved = Boolean(globalThis.__computeBleControl?.getSavedPedal?.());
      scanBtn.hidden = isConnected || !hasSaved;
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

  document.addEventListener("visibilitychange", syncWakeLock);
  window.addEventListener("hashchange", syncFromHash);
  syncFromHash();
}
