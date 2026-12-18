(function () {
  "use strict";

  const get = id => document.getElementById(id);
  const editor = get("system-editor");
  const saveButton = get("save-system");
  const message = get("save-message");
  const libraryMessage = get("library-message");
  const list = get("system-list");
  const served = location.protocol === "http:" && location.hostname === "127.0.0.1";
  if (!served && location.protocol !== "file:") {
    get("manuscript-link").href = "https://arxiv.org/abs/2604.26713";
  }
  let saving = false;
  let loadRevision = 0;

  async function libraryRequest(options) {
    const response = await fetch("/api/systems", options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }

  function libraryItem(saved) {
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
    type.textContent = system.entries ? "Constant linear drift" : "Boundary certification unavailable";
    item.append(heading, type);
    for (const [label, formula] of [["ẋ₁", saved.dx1], ["ẋ₂", saved.dx2]]) {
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

  function navigate() {
    const showLibrary = location.hash === "#systems";
    get("systems-screen").hidden = !showLibrary;
    get("plot-screen").hidden = showLibrary;
    get(showLibrary ? "systems-tab" : "plot-tab").setAttribute("aria-current", "page");
    get(showLibrary ? "plot-tab" : "systems-tab").removeAttribute("aria-current");
    if (showLibrary) refresh();
  }

  editor.addEventListener("input", () => {
    if (!saving) message.textContent = "";
  });

  editor.addEventListener("submit", async event => {
    event.preventDefault();
    if (!served || saving) return;
    const draft = { name: get("system-name").value, dx1: get("dx1").value, dx2: get("dx2").value };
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
          .every(([id, value]) => get(id).value === value)) editor.reset();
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
