import { useId } from "react";
import type { ReactNode } from "react";

/**
 * Tooltips of the app: the popover-react-tooltip skill (components/popover/popover.css + popover.js,
 * loaded in main.tsx) with the look of gcp-css (class gcp-tooltip).
 *
 *   const tip = useTipId();
 *
 *   // <button> or <a href>: interestfor
 *   <button interestfor={tip} aria-label="Remove">...</button>
 *
 *   // anything else (also a wrapper of a button which can be disabled: a disabled button ignores the mouse)
 *   <span {...tipTarget(tip)}>...</span>
 *
 *   <Tip id={tip}>Short text, nothing interactive</Tip>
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

type TipProps = {
  id: string;
  children: ReactNode;
  /** class of popover.css: top (default), bottom, left, right, top-left ... */
  where?: string;
};

export function Tip({ id, children, where = "top" }: TipProps) {
  return (
    <span id={id} popover="hint" data-popover="" className={`${where} gcp-tooltip`}>
      {children}
    </span>
  );
}

export default Tip;
