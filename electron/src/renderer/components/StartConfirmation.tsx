import { useRef } from "react";
import { Modal } from "./popover/PopoverModal.tsx";
import "./StartConfirmation.css";

/** gcp-css has no red button of its own: its primary color is replaced on this one button */
export const DANGER_BUTTON = {
  "--gcp-css-primary": "var(--gcp-css-error)",
  "--gcp-css-primary-hover": "#b3261e",
} as React.CSSProperties;

/** one entry which is going to delete files in its destination */
export type DestructiveEntry = {
  // position in the list, from 0
  index: number;
  source: string;
  target: string;
  // pre-flight warnings of this entry (empty source, shared destination)
  warnings: string[];
};

type StartConfirmationProps = {
  open: boolean;
  entries: DestructiveEntry[];
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Asked before a batch in which at least one entry has delete enabled (rclone sync):
 * lists what is going to lose files and asks Yes / No, the batch starts only from "Yes".
 * Stays mounted while closed (see PopoverModal.tsx), so do not render it conditionally.
 */
function StartConfirmation({ open, entries, onConfirm, onCancel }: StartConfirmationProps) {
  const noButton = useRef<HTMLButtonElement | null>(null);

  return (
    <Modal
      open={open}
      onClose={onCancel}
      // the safe answer has the focus: Enter right after the dialog opens does not delete anything
      onToggle={(isOpen) => {
        if (isOpen) noButton.current?.focus();
      }}
      className="start-confirmation"
      header="Run in destructive (delete) mode?"
      width="640px"
      animation="fade"
      footer={
        <>
          <button ref={noButton} type="button" className="secondary" onClick={onCancel}>
            No
          </button>
          <button type="button" style={DANGER_BUTTON} onClick={onConfirm}>
            Yes
          </button>
        </>
      }
    >
      <p>
        Files in the destination that do not exist in the source will be <strong>permanently deleted</strong> for{" "}
        {entries.length === 1 ? "this entry" : `these ${entries.length} entries`}:
      </p>
      <ul>
        {entries.map((entry) => (
          <li key={entry.index} className="start-confirmation-entry">
            <div>
              <span className="start-confirmation-label">#{entry.index + 1} source</span>
              <code>{entry.source}</code>
            </div>
            <div>
              <span className="start-confirmation-label">destination</span>
              <code>{entry.target}</code>
            </div>
            {entry.warnings.map((warning, i) => (
              <div key={i} className="start-confirmation-warning">
                ⚠ {warning}
              </div>
            ))}
          </li>
        ))}
      </ul>
      <p>Entries without delete only copy, nothing is removed by them.</p>
      <p>
        <strong>Start now?</strong>
      </p>
    </Modal>
  );
}

export default StartConfirmation;
