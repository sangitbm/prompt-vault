(() => {
  let lastFocusedEditable = null;

  function isEditable(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.tagName === "TEXTAREA" && !el.disabled && !el.readOnly) return true;
    if (el.isContentEditable) return true;
    return false;
  }

  document.addEventListener(
    "focusin",
    (event) => {
      if (isEditable(event.target)) {
        lastFocusedEditable = event.target;
      }
    },
    true
  );

  function findTargetInput() {
    if (isEditable(document.activeElement)) {
      return document.activeElement;
    }
    if (lastFocusedEditable && document.contains(lastFocusedEditable) && isEditable(lastFocusedEditable)) {
      return lastFocusedEditable;
    }

    const selectors = [
      "#prompt-textarea",
      "div.ProseMirror[contenteditable='true']",
      "div[contenteditable='true'][role='textbox']",
      "rich-textarea div[contenteditable='true']",
      "textarea"
    ];

    for (const selector of selectors) {
      const candidate = document.querySelector(selector);
      if (isEditable(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  function insertIntoTextarea(textarea, text) {
    textarea.focus();
    const start = typeof textarea.selectionStart === "number" ? textarea.selectionStart : textarea.value.length;
    const end = typeof textarea.selectionEnd === "number" ? textarea.selectionEnd : textarea.value.length;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);
    const nextValue = before + text + after;

    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
    if (nativeSetter) {
      nativeSetter.call(textarea, nextValue);
    } else {
      textarea.value = nextValue;
    }

    const caret = start + text.length;
    textarea.setSelectionRange(caret, caret);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function insertIntoContentEditable(el, text) {
    el.focus();

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !el.contains(selection.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    const insertedViaExec = document.execCommand("insertText", false, text);
    if (!insertedViaExec) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      const textNode = document.createTextNode(text);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      el.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: text
        })
      );
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "INSERT_PROMPT") return;

    const target = findTargetInput();
    if (!target) {
      sendResponse({
        ok: false,
        error: "No active prompt input box found. Click inside the chat box first."
      });
      return;
    }

    try {
      if (target.tagName === "TEXTAREA") {
        insertIntoTextarea(target, message.text);
      } else {
        insertIntoContentEditable(target, message.text);
      }
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({
        ok: false,
        error: err && err.message ? err.message : "Failed to insert prompt."
      });
    }
  });
})();
