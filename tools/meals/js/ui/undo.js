// Undo and Redo of the recipe book (shared editButtons) for the toolbar of a page: overview, recipe,
// editor, week plan. The page puts `el` in again when it rebuilds its toolbar and calls destroy() when it goes.

import { editButtons } from "../../../shared/edit.js";

export function bookEdit(app) {
  const edit = editButtons({ onUndo: () => app.undo(), onRedo: () => app.redo() });
  const update = () => { const s = app.store.get(); edit.update({ canUndo: s.canUndo, canRedo: s.canRedo, undoLabel: s.undoLabel, redoLabel: s.redoLabel }); };
  const destroy = app.store.subscribe((c) => { if (["canUndo", "canRedo", "undoLabel", "redoLabel"].some((k) => c.has(k))) update(); });
  update();
  return { el: edit.el, destroy };
}
