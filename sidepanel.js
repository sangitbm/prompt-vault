(() => {
  const STORAGE_KEY = "promptvault_items";
  const SUPPORTED_ORIGINS = [
    "https://chatgpt.com",
    "https://gemini.google.com",
    "https://claude.ai"
  ];

  const form = document.getElementById("prompt-form");
  const titleInput = document.getElementById("prompt-title");
  const tagsInput = document.getElementById("prompt-tags");
  const bodyInput = document.getElementById("prompt-body");
  const searchInput = document.getElementById("search-input");
  const promptList = document.getElementById("prompt-list");
  const promptCount = document.getElementById("prompt-count");
  const statusBanner = document.getElementById("status-banner");

  let allPrompts = [];

  function setStatus(message, type = "") {
    statusBanner.textContent = message;
    statusBanner.className = "pv-status" + (type ? ` ${type}` : "");
  }

  function parseTags(raw) {
    return raw
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .filter((t, idx, arr) => arr.indexOf(t) === idx);
  }

  async function loadPrompts() {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    allPrompts = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
    renderPrompts();
  }

  async function savePrompts(items) {
    allPrompts = items;
    await chrome.storage.local.set({ [STORAGE_KEY]: allPrompts });
    renderPrompts();
  }

  function filterPrompts(query) {
    const q = query.trim().toLowerCase();
    if (!q) return allPrompts;

    return allPrompts.filter((item) => {
      const inTitle = item.title.toLowerCase().includes(q);
      const inText = item.text.toLowerCase().includes(q);
      const inTags = item.tags.some((tag) => tag.includes(q));
      return inTitle || inText || inTags;
    });
  }

  function renderPrompts() {
    const filtered = filterPrompts(searchInput.value);
    promptCount.textContent = String(filtered.length);
    promptList.textContent = "";

    if (filtered.length === 0) {
      const empty = document.createElement("li");
      empty.className = "pv-empty";
      empty.textContent =
        allPrompts.length === 0
          ? "No prompts saved yet. Add your first prompt above."
          : "No saved prompts match your search.";
      promptList.appendChild(empty);
      return;
    }

    for (const item of filtered) {
      const li = document.createElement("li");
      li.className = "pv-item";

      const titleEl = document.createElement("div");
      titleEl.className = "pv-item-title";
      titleEl.textContent = item.title;
      li.appendChild(titleEl);

      if (item.tags.length > 0) {
        const tagsWrap = document.createElement("div");
        tagsWrap.className = "pv-tags";
        for (const tag of item.tags) {
          const span = document.createElement("span");
          span.className = "pv-tag";
          span.textContent = `#${tag}`;
          tagsWrap.appendChild(span);
        }
        li.appendChild(tagsWrap);
      }

      const previewEl = document.createElement("p");
      previewEl.className = "pv-item-preview";
      previewEl.textContent = item.text;
      li.appendChild(previewEl);

      const actions = document.createElement("div");
      actions.className = "pv-actions";

      const insertBtn = document.createElement("button");
      insertBtn.type = "button";
      insertBtn.className = "pv-btn pv-btn-primary pv-btn-sm";
      insertBtn.style.marginTop = "0";
      insertBtn.textContent = "Insert";
      insertBtn.addEventListener("click", () => handleInsert(item.text));

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "pv-btn pv-btn-sm";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", () => handleCopy(item.text));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "pv-btn pv-btn-sm pv-btn-danger";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => handleDelete(item.id));

      actions.append(insertBtn, copyBtn, delBtn);
      li.appendChild(actions);
      promptList.appendChild(li);
    }
  }

  async function handleInsert(text) {
    setStatus("Inserting prompt...");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab || !tab.id || !tab.url) {
      setStatus("No active tab detected.", "error");
      return;
    }

    const isSupported = SUPPORTED_ORIGINS.some((origin) => tab.url.startsWith(origin));
    if (!isSupported) {
      setStatus("Open chatgpt.com, gemini.google.com, or claude.ai to insert.", "error");
      return;
    }

    try {
      const response = await chrome.tabs.sendMessage(tab.id, {
        type: "INSERT_PROMPT",
        text
      });
      if (response && response.ok) {
        setStatus("Prompt inserted into chat box.", "success");
      } else {
        setStatus(
          (response && response.error) || "Could not find chat input box.",
          "error"
        );
      }
    } catch {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"]
        });
        const retryResponse = await chrome.tabs.sendMessage(tab.id, {
          type: "INSERT_PROMPT",
          text
        });
        if (retryResponse && retryResponse.ok) {
          setStatus("Prompt inserted into chat box.", "success");
        } else {
          setStatus(
            (retryResponse && retryResponse.error) || "Click inside the chat box and try again.",
            "error"
          );
        }
      } catch {
        setStatus("Unable to connect to page. Refresh the AI tab and retry.", "error");
      }
    }
  }

  async function handleCopy(text) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Prompt copied to clipboard.", "success");
    } catch {
      setStatus("Clipboard copy blocked by browser.", "error");
    }
  }

  async function handleDelete(id) {
    const next = allPrompts.filter((item) => item.id !== id);
    await savePrompts(next);
    setStatus("Prompt deleted.");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    const text = bodyInput.value.trim();
    const tags = parseTags(tagsInput.value);

    if (!title || !text) return;

    const newItem = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title,
      tags,
      text,
      createdAt: Date.now()
    };

    await savePrompts([newItem, ...allPrompts]);
    form.reset();
    setStatus(`Saved "${title}".`, "success");
  });

  searchInput.addEventListener("input", renderPrompts);

  loadPrompts();
})();
