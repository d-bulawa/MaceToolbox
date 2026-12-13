// Popovers, bottom sheets and the toast come from tools/shared/popover.js;
// this tool's classes: mi-pop, mi-sheet, mi-backdrop, #mi-toast.
import { configurePopover } from "../../../shared/popover.js";

configurePopover({ prefix: "mi", grip: "m-sheet-grip" });

export { openPopover, closePopover, isOpen, menuKeys, toast } from "../../../shared/popover.js";
