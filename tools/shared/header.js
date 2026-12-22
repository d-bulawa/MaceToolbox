// Shared by every tool that adds something: the primary button in the header (Mace Design standard).
//
// One orange button right of the search and left of the avatar ("Add Item", "Add Visit", …), on phones a
// round "+" at the same place. A page never carries its own add button or a floating one; it binds the
// header button to its own action, like the header search:
//
// const add = headerAdd();                     hidden until bound
// header.append(add.el); app.headAdd = add;
// app.headAdd.bind({ label: t("Add Item"), onClick: (e) => …, icon: Node });   icon optional (default: plus)
// app.headAdd.bind(null);                      a page without an add action (call it on every view change)

function plus() {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = '<path d="M12 5v14M5 12h14"/>';
  return s;
}

export function headerAdd(first = null) {
  let action = null;
  const el = document.createElement("button");
  el.type = "button";
  el.className = "m-btn m-headadd";
  el.addEventListener("click", (e) => action?.onClick?.(e));
  function bind(next) {
    action = next;
    el.hidden = !next;
    if (!next) return;
    const text = document.createElement("span");
    text.textContent = next.label;
    el.replaceChildren(next.icon || plus(), text);
    el.title = next.label;
  }
  bind(first);
  return { el, bind };
}
