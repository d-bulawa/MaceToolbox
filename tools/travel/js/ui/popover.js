// Popovers, bottom sheets and the toast come from tools/shared/popover.js;
// this tool's classes: tv-pop, tv-sheet, tv-backdrop, #tv-toast.
import { configurePopover } from "../../../shared/popover.js";

configurePopover({ prefix: "tv", grip: "m-sheet-grip" });

export { openPopover, closePopover, isOpen, menuKeys, toast } from "../../../shared/popover.js";
