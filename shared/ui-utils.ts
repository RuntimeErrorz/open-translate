/**
 * Shared typed UI helpers for Popup, SidePanel, and Options pages.
 */

export interface SelectOptionItem {
  value: string;
  label: string;
}

export function linesToArray(text: string | null | undefined): string[] {
  return String(text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function csvToArray(text: string | null | undefined): string[] {
  return String(text || "")
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function populateSelect(
  selOrId: string | HTMLSelectElement | null,
  options: readonly SelectOptionItem[],
  value?: string,
): void {
  const sel =
    typeof selOrId === "string" ? (document.getElementById(selOrId) as HTMLSelectElement | null) : selOrId;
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

export function downloadBlob(
  content: BlobPart,
  filename: string,
  mimeType = "application/octet-stream",
): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function $id<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function $input(id: string): HTMLInputElement {
  return document.getElementById(id) as HTMLInputElement;
}

export function $select(id: string): HTMLSelectElement {
  return document.getElementById(id) as HTMLSelectElement;
}

export function $textarea(id: string): HTMLTextAreaElement {
  return document.getElementById(id) as HTMLTextAreaElement;
}

export function $btn(id: string): HTMLButtonElement {
  return document.getElementById(id) as HTMLButtonElement;
}

export function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
