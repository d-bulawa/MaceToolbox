// Popovers, bottom sheets and the toast come from tools/shared/popover.js;
// this tool's classes: gm-pop, gm-sheet, gm-backdrop, #gm-toast.
import { configurePopover } from "../../../shared/popover.js";

configurePopover({ prefix: "gm", grip: "m-sheet-grip" });

export { openPopover, closePopover, isOpen, menuKeys, toast } from "../../../shared/popover.js";
