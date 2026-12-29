/**
 * Shared zero-build UI helpers for Popup, SidePanel, and Options pages.
 */

export function linesToArray(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function csvToArray(text) {
  return String(text || "")
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function populateSelect(selOrId, options, value) {
  const sel = typeof selOrId === "string" ? document.getElementById(selOrId) : selOrId;
  if (!sel) return;
  sel.textContent = "";
  for (const { value: v, label } of options) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = label;
    sel.appendChild(opt);
  }
  if (value !== undefined) sel.value = value;
}

export function downloadBlob(content, filename, mimeType = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
