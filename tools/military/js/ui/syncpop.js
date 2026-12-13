// Sync state: button in the header and its popover (state, waiting changes, conflicts with "Keep Other Version").
// Works without a server: the kit is kept on the device (IndexedDB) and synced when the server is reachable.
import { h, icon, btn } from "./dom.js";
import { openPopover, closePopover } from "./popover.js";
import { t, tn } from "../i18n.js";

export function syncLabel(app, s) {
  if (s.sync === "syncing") return { state: "busy", icon: "sync", text: t("Syncing"), long: t("Syncing with the server…") };
  if (s.conflicts.length) return { state: "warn", icon: "warn", text: tn(s.conflicts.length, "{n} conflict", "{n} conflicts"), long: t("Changes from two devices met. Check them in the sync menu.") };
  if (s.sync === "unconfigured" || s.sync === "auth") return { state: "off", icon: "cloudoff", text: t("This Device Only"), long: t("Not connected: everything is kept on this device. Connect in the profile menu.") };
  if (s.sync === "offline") return { state: "off", icon: "cloudoff", text: s.pending ? tn(s.pending, "{n} waiting", "{n} waiting") : t("Offline"), long: t("No connection: changes are kept on this device and synced later.") };
  if (s.sync === "error") return { state: "warn", icon: "warn", text: t("Sync Failed"), long: t(s.error || "Sync failed") };
  if (s.pending) return { state: "busy", icon: "sync", text: tn(s.pending, "{n} waiting", "{n} waiting"), long: t("Changes wait for the next sync.") };
  return { state: "ok", icon: "cloud", text: t("Synced"), long: t("Everything is synced.") };
}

const SECTION = { items: "Item", places: "Storage Place", templates: "Template", checklists: "Checklist" };

export function openSync(app, anchor) {
  openPopover({
    id: "sync", anchor, label: t("Sync"), width: 380,
    content: (close) => {
      const s = app.repo.state;
      const lab = syncLabel(app, s);
      const root = h("div", { class: "mi-syncpop" },
        h("div", { class: "m-pop-title" }, t("Sync")),
        h("p", { class: "mi-pnote" }, lab.long),
        h("p", { class: "mi-pnote" }, s.lastSync ? t("Last synced {when}.", { when: new Date(s.lastSync).toLocaleString() }) : t("Not synced yet.")),
        s.pending ? h("p", { class: "mi-pnote" }, tn(s.pending, "{n} change waits on this device.", "{n} changes wait on this device.")) : null,
        h("p", { class: "mi-pnote" }, app.secure ? t("This page could keep working without a connection once it is installed.") : t("Your data stays on this device without a connection; the page itself needs the connection to open until the dashboard runs over HTTPS.")));
      if (s.conflicts.length) {
        root.append(h("div", { class: "m-pop-title" }, t("Conflicts")));
        s.conflicts.forEach((c, i) => {
          const name = c.other?.name || c.other?.title || c.id;
          root.append(h("div", { class: "mi-conflict" },
            h("p", { class: "mi-pnote" }, h("b", {}, `${t(SECTION[c.section] || "Entry")}: ${name}`), " ",
              c.kept === "device" ? t("This device's change was kept; the server had another one.") : t("The server's newer change was kept; this device had another one."),
              c.other?.deleted ? ` ${t("The other version deleted it.")}` : ""),
            h("div", { class: "mi-endrow" },
              btn(t("Dismiss"), () => { app.repo.dismissConflict(i); close(); }, { variant: "ghost", cls: "mi-small" }),
              btn(t("Keep Other Version"), () => { app.repo.keepOther(i); close(); }, { cls: "mi-small" }))));
        });
      }
      root.append(h("div", { class: "mi-endrow" }, btn(t("Sync Now"), () => { closePopover({ restoreFocus: false }); app.repo.sync(); }, { iconName: "sync" })));
      return root;
    },
  });
}

