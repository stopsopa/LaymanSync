import { useId } from "react";

/**
 * Helpers of Tip.tsx (in a file of their own: a file with a component exports only components,
 * otherwise hot reload of React does not work for it).
 */

/** unique id of one tooltip, safe in every attribute */
export function useTipId(): string {
  return `tip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/**
 * Attributes of an element which is not a <button> / <a href>: tooltip on mouse hover and on keyboard focus.
 * popoverTargetAction "show": a click on the element never hides the tooltip the hover has just shown.
 */
export function tipTarget(id: string) {
  return {
    popoverTarget: id,
    popoverTargetAction: "show" as const,
    "data-popover-hover": "",
    "aria-describedby": id,
  };
}
