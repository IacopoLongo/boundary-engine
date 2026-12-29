(function () {
  "use strict";

  const get = id => document.getElementById(id);
  const editor = get("system-editor");
  const saveButton = get("save-system");
  const message = get("save-message");
  const libraryMessage = get("library-message");
  const list = get("system-list");
  const sharedList = get("shared-list");
  const sharedMessage = get("shared-message");
  const sharingMessage = get("sharing-message");
  const submitSystem = get("submit-system");
  const served = location.protocol === "http:" && location.hostname === "127.0.0.1";
  if (!served && location.protocol !== "file:") {
    get("manuscript-link").href = "https://arxiv.org/abs/2604.26713";
  }
  let saving = false;
  let loadRevision = 0;
  let sharedRequest = 0;
  let sharingRevision = 0;

  async function libraryRequest(options) {
    const response = await fetch("/api/systems", options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }

  function libraryItem(saved, shared = false) {
    const system = SystemFormulas.validateSystem(saved);
    const item = document.createElement("li");
    item.dataset.systemId = saved.id;
    const heading = document.createElement("div");
    heading.className = "saved-heading";
    const title = document.createElement("h3");
    title.textContent = saved.name;
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "Open";
    open.setAttribute("aria-label", `Open ${saved.name}`);
    open.addEventListener("click", () => {
      document.dispatchEvent(new CustomEvent("open-system", { detail: system }));
      location.hash = "plot";
      navigate();
      get("model").focus();
    });
    heading.append(title, open);

    const type = document.createElement("p");
    type.className = "system-type";
    type.textContent = shared ? "Certified constant linear drift"
      : system.entries ? "Constant linear drift" : "Boundary certification unavailable";
    item.append(heading, type);
    for (const [label, formula] of [["x₁′", saved.dx1], ["x₂′", saved.dx2]]) {
      const row = document.createElement("code");
      row.textContent = `${label} = ${formula}`;
      item.append(row);
    }
    return item;
  }

  async function refresh() {
    if (!served) {
      libraryMessage.textContent = "Start the local server from the launch instructions to save and open systems.";
      return;
    }
    const request = ++loadRevision;
    libraryMessage.textContent = "Loading saved systems…";
    try {
      const systems = await libraryRequest();
      if (request !== loadRevision) return;
      list.replaceChildren(...systems.map(libraryItem));
      libraryMessage.textContent = systems.length ? "" : "No systems saved yet.";
    } catch (error) {
      if (request !== loadRevision) return;
      list.replaceChildren();
      libraryMessage.textContent = `The library could not load. ${error.message}`;
    }
  }

  async function refreshShared() {
    if (location.protocol === "file:") {
      sharedMessage.textContent = "Open the hosted app or start the local server to view the shared library.";
      return null;
    }
    const request = ++sharedRequest;
    sharedMessage.textContent = "Loading shared systems…";
    try {
      const response = await fetch("shared-systems.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const systems = SharedSystems.parseLibrary(await response.json());
      if (request === sharedRequest) {
        sharedList.replaceChildren(...systems.map(system => libraryItem(system, true)));
        sharedMessage.textContent = systems.length ? "" : "No shared systems yet.";
      }
      return systems;
    } catch (error) {
      if (request === sharedRequest) {
        sharedList.replaceChildren();
        sharedMessage.textContent = `The shared library could not load. ${error.message}`;
      }
      return null;
    }
  }

  function navigate() {
    const showLibrary = location.hash === "#systems";
    get("systems-screen").hidden = !showLibrary;
    get("plot-screen").hidden = showLibrary;
    get(showLibrary ? "systems-tab" : "plot-tab").setAttribute("aria-current", "page");
    get(showLibrary ? "plot-tab" : "systems-tab").removeAttribute("aria-current");
    if (showLibrary) {
      refresh();
      refreshShared();
    }
  }

  function draftSystem() {
    return { name: get("system-name").value, dx1: get("dx1").value, dx2: get("dx2").value };
  }

  function clearSharing() {
    sharingRevision++;
    submitSystem.hidden = true;
    submitSystem.removeAttribute("href");
    sharingMessage.textContent = "";
  }

  get("check-sharing").addEventListener("click", async () => {
    clearSharing();
    const request = sharingRevision;
    try {
      const draft = draftSystem();
      const result = SharedSystems.check(draft);
      sharingMessage.textContent = result.explanation;
      if (result.status !== "eligible") return;
      sharingMessage.textContent = "Certified. Checking the shared library…";
      const systems = await refreshShared();
      if (request !== sharingRevision) return;
      if (!systems) {
        sharingMessage.textContent = "Certified. Open the hosted app or reload the shared library before submitting.";
        return;
      }
      const checked = SharedSystems.check(draft, systems);
      sharingMessage.textContent = checked.explanation;
      if (checked.status !== "eligible") return;
      sharingMessage.textContent += " You can submit the formulas for review in a public GitHub issue.";
      submitSystem.href = SharedSystems.submissionURL(checked.system);
      submitSystem.hidden = false;
    } catch (error) {
      sharingMessage.textContent = error.message;
    }
  });

  editor.addEventListener("input", () => {
    if (!saving) message.textContent = "";
    clearSharing();
  });

  editor.addEventListener("submit", async event => {
    event.preventDefault();
    if (!served || saving) return;
    const draft = draftSystem();
    try {
      SystemFormulas.validateSystem(draft);
    } catch (error) {
      message.textContent = error.message;
      return;
    }
    saving = true;
    saveButton.disabled = true;
    message.textContent = "Saving…";
    try {
      const saved = await libraryRequest({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if ([["system-name", draft.name], ["dx1", draft.dx1], ["dx2", draft.dx2]]
          .every(([id, value]) => get(id).value === value)) {
        editor.reset();
        clearSharing();
      }
      message.textContent = `Saved ${saved.name}.`;
      await refresh();
    } catch (error) {
      message.textContent = `Save failed. ${error.message}`;
    } finally {
      saving = false;
      saveButton.disabled = false;
    }
  });

  saveButton.disabled = !served;
  window.addEventListener("hashchange", navigate);
  navigate();
})();
