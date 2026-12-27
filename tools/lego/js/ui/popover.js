// Popovers, bottom sheets and the toast come from tools/shared/popover.js;
// this tool's classes: lg-pop, lg-sheet, lg-backdrop, #lg-toast.
import { configurePopover } from "../../../shared/popover.js";

configurePopover({ prefix: "lg", grip: "m-sheet-grip" });

export { openPopover, closePopover, isOpen, menuKeys, toast } from "../../../shared/popover.js";
