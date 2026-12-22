// Undo and Redo of the working document (shared editButtons) for the toolbars of Files, Pages and Edit.
// The view puts `el` in again when it rebuilds its toolbar and calls destroy() when it goes.

import { editButtons } from "../../../shared/edit.js";
import { t } from "../i18n.js";

export function docEdit(app) {
  const edit = editButtons({ onUndo: () => app.undo(), onRedo: () => app.redo() });
  const update = () => {
    const x = app.history;
    edit.update({ canUndo: x.canUndo, canRedo: x.canRedo, undoLabel: t(x.undoLabel || "Change"), redoLabel: t(x.redoLabel || "Change") });
  };
  const destroy = app.store.subscribe((c) => { if (c.has("doc")) update(); });
  update();
  return { el: edit.el, destroy };
}
