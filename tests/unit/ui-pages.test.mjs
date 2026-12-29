import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { setUiLocaleOverride, t } from "../../shared/i18n.js";
import { csvToArray, linesToArray } from "../../shared/ui-utils.js";

const SUPPORTED_UI_LOCALES = ["zh-CN", "zh-TW", "en", "ja"];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(__dirname, "../..");

describe("UI pages, i18n parity, shared tokens & accessibility", () => {
  it("shared/ui-utils.js parses lines and CSV reliably", () => {
    assert.deepEqual(linesToArray(" a \r\n\n b \n"), ["a", "b"]);
    assert.deepEqual(csvToArray("en, zh-CN，ja\nko"), ["en", "zh-CN", "ja", "ko"]);
  });

  it("shared/i18n.js maintains full key coverage across all 4 supported locales", () => {
    assert.deepEqual(SUPPORTED_UI_LOCALES, ["zh-CN", "zh-TW", "en", "ja"]);
    const criticalKeys = [
      "app.name",
      "options.title",
      "common.saved",
      "common.copy",
      "common.insert",
      "popup.translate",
      "popup.clearCache",
      "side.translate",
      "side.sourceText",
      "side.translateAction",
      "side.ask",
      "side.explainSelection",
      "side.rulePicker",
      "popup.rulePicker",
      "rulePicker.title",
      "rulePicker.exclude",
      "rulePicker.stayOriginal",
      "rulePicker.forceInclude",
      "rulePicker.atomicBlock",
      "search.bilingualButton",
      "opt.nav.basic",
      "opt.nav.developer",
    ];
    for (const locale of SUPPORTED_UI_LOCALES) {
      setUiLocaleOverride(locale);
      for (const k of criticalKeys) {
        const val = t(k);
        assert.ok(val && val !== k, `Missing i18n translation for ${locale}:${k}`);
      }
    }
    setUiLocaleOverride("auto");
  });

  it("Popup, SidePanel, and Options all link shared/ui-base.css and expose ARIA landmarks", () => {
    const popupHtml = fs.readFileSync(path.join(WORKSPACE, "popup/popup.html"), "utf8");
    const sideHtml = fs.readFileSync(path.join(WORKSPACE, "sidepanel/sidepanel.html"), "utf8");
    const optHtml = fs.readFileSync(path.join(WORKSPACE, "options/options.html"), "utf8");

    for (const [name, html] of [
      ["popup.html", popupHtml],
      ["sidepanel.html", sideHtml],
      ["options.html", optHtml],
    ]) {
      assert.match(html, /href="\.\.\/shared\/ui-base\.css"/, `${name} must link shared/ui-base.css`);
      assert.match(html, /role="status"\s+aria-live="polite"/, `${name} must have live status region`);
    }

    // Popup ARIA & cleanup & Rule Picker button
    assert.match(popupHtml, /id="modeDual"[^>]*aria-pressed/);
    assert.match(popupHtml, /id="areaAll"[^>]*aria-pressed/);
    assert.match(popupHtml, /id="maskBtn"[^>]*aria-pressed/);
    assert.match(popupHtml, /id="rulePickerBtn"/);
    assert.doesNotMatch(popupHtml, /id="siteChecks"/);

    // SidePanel ARIA tablist/tabpanel & Rule Picker button
    assert.match(sideHtml, /role="tablist"/);
    assert.match(sideHtml, /role="tab"[^>]*aria-selected="true"/);
    assert.match(sideHtml, /role="tabpanel"/);
    assert.match(sideHtml, /id="pageRulePickerBtn"/);

    // Options cleanup, flattened nav-row (zero nested interactive div[role="button"]), label[for] associations, Tencent projectId, universal pTimeoutMs, and backup safety
    assert.doesNotMatch(optHtml, /class="nav-item"[^>]*role="button"/, "Options sidebar must not nest switches inside div[role=button]");
    assert.match(optHtml, /class="nav-row"/);
    assert.match(optHtml, /<label class="row-title" for="translationMask">/);
    assert.doesNotMatch(optHtml, /id="themePreviewBox"/);
    assert.doesNotMatch(optHtml, /id="providerDynamicWrap"/);
    assert.match(optHtml, /id="pProjectId"/);
    assert.match(optHtml, /data-for="[^"]*custom-http[^"]*"[\s\S]{0,160}id="pTimeoutMs"/);

    const backupJs = fs.readFileSync(path.join(WORKSPACE, "options/backup-ui.js"), "utf8");
    assert.match(backupJs, /preserveLocalSecrets/);
    assert.match(backupJs, /summarizeImportRisks/);
  });
});
