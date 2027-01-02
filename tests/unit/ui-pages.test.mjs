import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { getI18nKeys, registerI18nBundle, setUiLocaleOverride, SUPPORTED_UI_LOCALES, t } from "../../shared/i18n.ts";
import { OPTIONS_I18N_BUNDLE } from "../../options/options-i18n.ts";
import { csvToArray, linesToArray } from "../../shared/ui-utils.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(__dirname, "../..");

describe("UI pages, i18n parity, shared tokens & accessibility", () => {
  it("shared/ui-utils.ts parses lines and CSV reliably", () => {
    assert.deepEqual(linesToArray(" a \r\n\n b \n"), ["a", "b"]);
    assert.deepEqual(csvToArray("en, zh-CN，ja\nko"), ["en", "zh-CN", "ja", "ko"]);
  });

  it("shared/i18n.ts + options-i18n.ts maintain 100% key parity across all 4 locales and cover every HTML data-i18n attribute", () => {
    assert.deepEqual([...SUPPORTED_UI_LOCALES], ["zh-CN", "zh-TW", "en", "ja"]);
    const optBaseKeys = Object.keys(OPTIONS_I18N_BUNDLE["zh-CN"]).sort();
    for (const locale of SUPPORTED_UI_LOCALES) {
      assert.deepEqual(
        Object.keys(OPTIONS_I18N_BUNDLE[locale]).sort(),
        optBaseKeys,
        `OPTIONS_I18N_BUNDLE.${locale} keys must match zh-CN`,
      );
    }
    registerI18nBundle(OPTIONS_I18N_BUNDLE);
    const baseKeys = getI18nKeys("zh-CN").sort();
    for (const locale of SUPPORTED_UI_LOCALES) {
      assert.deepEqual(getI18nKeys(locale).sort(), baseKeys, `Locale ${locale} keys must match zh-CN`);
    }
    const htmlFiles = ["popup/popup.html", "sidepanel/sidepanel.html", "options/options.html"];
    const htmlKeys = new Set();
    for (const rel of htmlFiles) {
      const html = fs.readFileSync(path.join(WORKSPACE, rel), "utf8");
      for (const m of html.matchAll(/data-i18n(?:-(?:placeholder|title))?="([^"]+)"/g)) {
        htmlKeys.add(m[1]);
      }
    }
    assert.ok(htmlKeys.size >= 200, `Expected >=200 data-i18n attributes in UI HTML, got ${htmlKeys.size}`);
    for (const locale of SUPPORTED_UI_LOCALES) {
      setUiLocaleOverride(locale);
      for (const k of new Set([...baseKeys, ...htmlKeys])) {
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
    assert.match(optHtml, /<label class="row-title" for="translationMask"[\s>]/);
    assert.doesNotMatch(optHtml, /id="themePreviewBox"/);
    assert.doesNotMatch(optHtml, /id="providerDynamicWrap"/);
    assert.match(optHtml, /id="pProjectId"/);
    assert.match(optHtml, /data-for="[^"]*custom-http[^"]*"[\s\S]{0,240}id="pTimeoutMs"/);

    const backupJs = fs.readFileSync(path.join(WORKSPACE, "options/backup-ui.ts"), "utf8");
    assert.match(backupJs, /preserveLocalSecrets/);
    assert.match(backupJs, /summarizeImportRisks/);
  });
});
