// The owner field of accounts and assets: the Mace tag picker with the names known so far; a new name is typed once
// and offered from then on (kept in this browser, mn-people).
import { h } from "./dom.js";
import { t } from "../i18n.js";
import * as S from "../settings.js";
import { tagPicker } from "../../../shared/controls.js";
import { currentUser } from "../../../shared/account.js";
import { cleanOwners, knownOwners } from "../model/owners.js";

const KEY = "people";
const typed = () => { try { return cleanOwners(JSON.parse(S.get(KEY, "[]"))); } catch { return []; } };

/** { el, value() } for a form. */
export function ownerField(app, values = []) {
  const s = app.store.get(), me = currentUser({ demo: app.mock || app.demo, user: app.user })?.name;
  const known = knownOwners(s.docs, s.vaults, [...(Array.isArray(app.config.people) ? app.config.people : []), ...typed(), me].filter(Boolean));
  const picker = tagPicker({ values, options: known, label: t("Owner"), placeholder: t("Choose or type a name"), normalize: (v) => cleanOwners([v])[0] || "",
    onChange: (list) => { const more = list.filter((n) => !known.includes(n)); if (more.length) S.set(KEY, JSON.stringify(cleanOwners([...typed(), ...more]))); } });
  return { el: h("div", { class: "m-field", role: "group", "aria-label": t("Owner") }, h("span", { class: "m-label" }, t("Owner")), picker), value: () => cleanOwners(picker.values) };
}
