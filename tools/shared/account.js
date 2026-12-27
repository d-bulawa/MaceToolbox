// Shared by every tool and the dashboard: who is signed in, and the Log Out / Switch Account
// actions of the profile menu.
//
// There is no central sign-in yet: each tool keeps its own address and token in this browser
// (prefix-*, e.g. gm-token, fam-ha-token). The person is published by the dashboard and by tools
// that learn it from their backend (Home Assistant user) under localStorage "np-user"
// ({ name, picture }). The demo (Pages, ?mock=1) always shows the sample user "Dennis".
//
// Log Out forgets every stored credential of every tool in this browser (one person, one
// toolbox) and reloads; each tool then shows its connection form. Switch Account does the same
// and opens the current tool's connection form for the other person's token.

export const DEMO_USER = Object.freeze({ name: "Dennis", picture: "../../images/avatar-demo.webp" });

const USER_KEY = "np-user";
// Stored secrets of the tools: <prefix>-[...-]token|key|pass|password (ab-key, gm-token, fam-ha-token,
// st-dns-pass, mn-pl-token, …). Addresses, user names and view settings stay.
const PREFIXES = ["ab", "fam", "gm", "gn", "hl", "hm", "lb", "lg", "meals", "mi", "mn", "mp", "pe", "st", "tv"];
const SECRET = new RegExp(`^(?:${PREFIXES.join("|")})-(?:[a-z]+-)*(?:token|key|pass|password)$`);

/** The person to show in the profile menu: demo user, the user the tool knows, or the published one. */
export function currentUser({ demo = false, user = null } = {}) {
  if (demo) return DEMO_USER;
  if (user?.name) return user;
  try {
    const u = JSON.parse(localStorage.getItem(USER_KEY) || "null");
    if (u && typeof u.name === "string" && u.name) return { name: u.name, picture: typeof u.picture === "string" ? u.picture : "" };
  } catch { /* ignore */ }
  return null;
}

/** A tool that learned the signed-in person (e.g. from Home Assistant) publishes it for the others. */
export function rememberUser(user) {
  if (!user?.name) return;
  try { localStorage.setItem(USER_KEY, JSON.stringify({ name: user.name, picture: user.picture || "" })); } catch { /* private mode */ }
}

/** Names of the stored credentials (for tests and the dashboard). */
export function credentialKeys() {
  const out = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (SECRET.test(k)) out.push(k); } } catch { /* ignore */ }
  return out;
}

/** Forget every tool's stored credentials and the published person. */
export function forgetCredentials() {
  try {
    for (const k of credentialKeys()) localStorage.removeItem(k);
    localStorage.removeItem(USER_KEY);
  } catch { /* ignore */ }
}

/** Name for the change log while there is no central sign-in: the known person, else Dennis. */
export const logName = () => currentUser()?.name || DEMO_USER.name;

export const initialsOf = (name) => (name || "").trim().split(/\s+/).slice(0, 2).map((w) => (w[0] || "").toUpperCase()).join("");

/** Paint a round avatar (m-avatar): the picture, else the initials, else the given fallback node. */
export function paintAvatar(el, user, fallback = null) {
  const initials = () => el.replaceChildren(initialsOf(user?.name) || fallback || "");
  if (user?.picture) {
    const img = document.createElement("img");
    img.src = user.picture; img.alt = ""; img.referrerPolicy = "no-referrer"; img.className = "m-avatar-img";
    img.addEventListener("error", initials, { once: true });
    el.replaceChildren(img);
  } else initials();
  el.toggleAttribute("data-photo", !!user?.picture);
}
