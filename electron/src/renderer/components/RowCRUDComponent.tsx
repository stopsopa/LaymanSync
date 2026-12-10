import { useState, useRef, useEffect, useId } from "react";
import type { FC } from "react";
import type { MainOptionalTypes } from "../../tools/commonTypes";
import DropzoneDirectory from "./DropzoneDirectory";
import { Modal } from "./popover/PopoverModal.tsx";
import { DANGER_BUTTON } from "./StartConfirmation";
import { Tip } from "./Tip";
import { tipTarget, useTipId } from "./tipTarget";
import { LogView, LogCount, DeletedCount } from "./LogView";
import "./RowCRUDComponent.css";
import type { RowState, RowPreflight } from "./Wizard";

// Finder is the file manager of macOS only
const REVEAL_LABEL =
  window.electronAPI.platform === "darwin"
    ? "Reveal in Finder"
    : window.electronAPI.platform === "win32"
      ? "Show in Explorer"
      : "Open folder";

// Dedicated drag type for row reordering, so the card ignores every other kind of drag (files, folders, text)
const ROW_DND_TYPE = "application/x-laymansync-row";

interface RowCRUDComponentProps {
  item: MainOptionalTypes;
  index: number;
  onUpdate: (index: number, updates: Partial<MainOptionalTypes>) => void;
  onRemove: (index: number) => void;
  onMove: (dragIndex: number, hoverIndex: number) => void;
  isSyncing: boolean;
  state?: RowState;
  dirExistence?: { source: boolean; target: boolean };
  preflight?: RowPreflight;
}

const RowCRUDComponent: FC<RowCRUDComponentProps> = ({
  item,
  index,
  onUpdate,
  onRemove,
  onMove,
  isSyncing,
  state,
  dirExistence,
  preflight,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [userToggle, setUserToggle] = useState<{ status: string | undefined; expanded: boolean } | null>(null);
  const removeNoButton = useRef<HTMLButtonElement | null>(null);
  const deleteId = useId();
  const tipExists = useTipId();
  const tipMissing = useTipId();
  const tipDelete = useTipId();
  const tipDrag = useTipId();
  const tipRemove = useTipId();
  const scrollRef = useRef<HTMLPreElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [logHeight, setLogHeight] = useState(160);
  const isResizingRef = useRef(false);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current) return;

      const newHeight = Math.max(100, Math.min(800, e.clientY - (scrollRef.current?.getBoundingClientRect().top || 0)));
      setLogHeight(newHeight);
    };

    const handleMouseUp = () => {
      isResizingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  const handleDragStart = (e: React.DragEvent) => {
    if (isSyncing) return;

    // Set the entire card as the drag image even though we only drag by the handle
    if (cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      // Calculate where the cursor is relative to the card to keep it positioned properly
      e.dataTransfer.setDragImage(cardRef.current, e.clientX - rect.left, e.clientY - rect.top);
    }

    e.dataTransfer.setData(ROW_DND_TYPE, index.toString());
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent) => {
    // Only claim the drag when it is a row reorder. Anything else (e.g. a folder dragged from Finder
    // that missed the dropzone) must not be accepted by the card.
    if (isSyncing || !e.dataTransfer.types.includes(ROW_DND_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setIsDraggingOver(true);
  };

  const handleDragLeave = () => {
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (isSyncing || !e.dataTransfer.types.includes(ROW_DND_TYPE)) return;
    e.preventDefault();
    setIsDraggingOver(false);
    const dragIndex = Number.parseInt(e.dataTransfer.getData(ROW_DND_TYPE), 10);
    if (!Number.isInteger(dragIndex) || dragIndex === index) return;
    onMove(dragIndex, index);
  };

  const handleRevealSource = () => {
    if (item.source) {
      window.electronAPI.revealDirectory(item.source);
    }
  };

  const handleRevealTarget = () => {
    if (item.target) {
      window.electronAPI.revealDirectory(item.target);
    }
  };

  // Logs open by themselves while the entry runs and after it ended, and close after Reset.
  // Derived from the status, only the choice of the user (click on Show / Hide Logs) is state:
  // it is forgotten when the status changes, so the next run opens the log again.
  const autoExpanded =
    state?.status === "running" || state?.status === "done" || state?.status === "error" || state?.status === "stopped";
  const isLogsExpanded = userToggle && userToggle.status === state?.status ? userToggle.expanded : autoExpanded;

  const progressPercent =
    state?.status === "done" || state?.status === "error" ? "100%" : state?.progress?.progressPercentHuman || "0%";
  const statusLabel = () => {
    if (!state) return "Waiting in queue";
    if (state.status === "running") return `${state.preview ? "Preview" : "Syncing"}: ${progressPercent}`;
    if (state.status === "done") {
      return state.preview
        ? `Preview finished - nothing was changed (${state.duration || "0s"})`
        : `Finished (${state.duration || "0s"})`;
    }
    if (state.status === "error") return "Error occurred";
    if (state.status === "stopped") return `Stopped by user at ${state.progress?.progressPercentHuman || "0%"}`;
    if (state.status === "skipped") return "Skipped - not started";
    return "Waiting in queue";
  };

  const renderExistenceIcon = (exists: boolean | undefined, path: string | undefined) => {
    if (!path) return null;

    return (
      <span
        tabIndex={0}
        {...tipTarget(exists ? tipExists : tipMissing)}
        className={`row-existence ${exists ? "exists" : ""}`}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {exists ? (
            <polyline points="20 6 9 17 4 12"></polyline>
          ) : (
            <>
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </>
          )}
        </svg>
      </span>
    );
  };

  // the look of every state is in RowCRUDComponent.css
  const cardClass = [
    "config-item-card",
    isDraggingOver ? "dragging-over" : "",
    isSyncing ? "is-syncing" : "",
    isSyncing && state?.status === "waiting" ? "is-queued" : "",
    state ? `is-${state.status}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={cardRef}
      className={cardClass}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="row-top">
        {/* DRAG HANDLE */}
        <div className="row-handle" draggable={!isSyncing} onDragStart={handleDragStart} {...tipTarget(tipDrag)}>
          <svg width="12" height="20" viewBox="0 0 12 20" fill="currentColor">
            <circle cx="2" cy="2" r="1.5" />
            <circle cx="2" cy="8" r="1.5" />
            <circle cx="2" cy="14" r="1.5" />
            <circle cx="10" cy="2" r="1.5" />
            <circle cx="10" cy="8" r="1.5" />
            <circle cx="10" cy="14" r="1.5" />
          </svg>
        </div>

        <div className="row-directories">
          {/* FIRST ROW: SOURCE */}
          <div className="row-directory">
            <div className="row-directory-field">
              <label className="row-directory-label">Source Directory</label>
              <DropzoneDirectory
                className="row-dropzone"
                onChange={(path) => onUpdate(index, { source: path })}
                disabled={isSyncing}
              >
                <div className={`row-path ${item.source ? "" : "is-empty"}`}>
                  {item.source || "Select source directory (click or drag & drop)..."}
                </div>
              </DropzoneDirectory>
            </div>
            <div className="row-directory-status">{renderExistenceIcon(dirExistence?.source, item.source)}</div>
            <button
              onClick={handleRevealSource}
              disabled={!item.source || isSyncing || !dirExistence?.source}
              type="button"
              className="secondary"
              style={{ marginTop: "16px", whiteSpace: "nowrap" }}
            >
              {REVEAL_LABEL}
            </button>
          </div>

          {/* SECOND ROW: DESTINATION */}
          <div className="row-directory">
            <div className="row-directory-field">
              <label className="row-directory-label">Destination Directory</label>
              <DropzoneDirectory
                className="row-dropzone"
                onChange={(path) => onUpdate(index, { target: path })}
                disabled={isSyncing}
              >
                <div className={`row-path ${item.target ? "" : "is-empty"}`}>
                  {item.target || "Select destination directory (click or drag & drop)..."}
                </div>
              </DropzoneDirectory>
            </div>
            <div className="row-directory-status">{renderExistenceIcon(dirExistence?.target, item.target)}</div>
            <button
              onClick={handleRevealTarget}
              disabled={!item.target || isSyncing || !dirExistence?.target}
              type="button"
              className="secondary"
              style={{ marginTop: "16px", whiteSpace: "nowrap" }}
            >
              {REVEAL_LABEL}
            </button>
          </div>
        </div>
      </div>

      {/* THIRD ROW: DELETE FLAG */}
      <div className="row-delete">
        {/* gcp-css checkbox. Red when ticked: the primary color is replaced for this one wrapper */}
        <div
          className="checkbox-wrapper"
          {...tipTarget(tipDelete)}
          style={
            {
              width: "fit-content",
              "--gcp-css-field-gap": "0px",
              "--gcp-css-primary": "var(--gcp-css-error)",
              ...(item.delete ? { "--gcp-css-text": "var(--gcp-css-error)" } : {}),
            } as React.CSSProperties
          }
        >
          <input
            type="checkbox"
            id={deleteId}
            checked={!!item.delete}
            onChange={(e) => !isSyncing && onUpdate(index, { delete: e.target.checked })}
            disabled={isSyncing}
          />
          <label htmlFor={deleteId}>Enable Destructive Delete</label>
        </div>

        <Tip id={tipDelete} where="right">
          <strong>Warning:</strong> This flag will delete files in the destination that do not exist in the source. Use
          with caution!
        </Tip>
      </div>

      {/* PRE-FLIGHT: problems block Start, warnings do not */}
      {preflight && (preflight.problems.length > 0 || preflight.warnings.length > 0) && (
        <div className="row-preflight">
          {preflight.problems.map((text, i) => (
            <div key={`p${i}`} role="alert" className="problem">
              ✕ {text}
            </div>
          ))}
          {preflight.warnings.map((text, i) => (
            <div key={`w${i}`} className="warning">
              ⚠ {text}
            </div>
          ))}
        </div>
      )}

      {/* FOURTH ROW: PROGRESS BAR & REMOVE */}
      <div className="row-progress-line">
        <span className="row-status">
          <span className="row-status-dot" />
          {statusLabel()}
        </span>
        {state && <DeletedCount index={index} preview={!!state.preview} />}
        <div
          className="row-progress"
          style={{ "--row-progress": state?.status === "error" ? "100%" : progressPercent } as React.CSSProperties}
        >
          <div className="row-progress-fill" />
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          disabled={isSyncing}
          type="button"
          className="secondary"
          interestfor={tipRemove}
          aria-label="Remove this entry"
          style={{ ...DANGER_BUTTON, padding: "0 7px", flexShrink: 0 }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            <line x1="10" y1="11" x2="10" y2="17"></line>
            <line x1="14" y1="11" x2="14" y2="17"></line>
          </svg>
        </button>
      </div>

      {/* what went wrong, in one line. The rest (details, recent log lines) is in the log below */}
      {state?.status === "error" && state.error && (
        <div role="alert" className="row-error">
          {state.error.split("\n")[0]}
        </div>
      )}

      {/* FIFTH ROW: LOG TOGGLE */}
      <div className="row-log-toggle">
        <button
          type="button"
          className="secondary"
          onClick={() => setUserToggle({ status: state?.status, expanded: !isLogsExpanded })}
          style={{ gap: "4px", fontSize: "12px", lineHeight: "24px", padding: "0 8px" }}
        >
          {isLogsExpanded ? "▼ Hide Logs" : "▶ Show Logs"}
          <LogCount index={index} />
        </button>
      </div>

      {/* LOG SECTION */}
      {isLogsExpanded && (
        <div className="row-log" style={{ "--row-log-height": `${logHeight}px` } as React.CSSProperties}>
          <pre ref={scrollRef}>
            <LogView
              index={index}
              scrollRef={scrollRef}
              placeholder={!state || state.status === "waiting" ? "Waiting in queue..." : "Initializing..."}
            />
            {state?.error && (
              <div className="row-log-error">
                {state.status === "stopped" ? "" : "ERROR: "}
                {state.error}
              </div>
            )}
          </pre>
          <div
            className="row-log-resize"
            onMouseDown={(e) => {
              e.preventDefault();
              isResizingRef.current = true;
              document.body.style.cursor = "ns-resize";
              document.body.style.userSelect = "none";
            }}
          />
        </div>
      )}

      <Tip id={tipExists}>Directory exists</Tip>
      <Tip id={tipMissing}>Directory does not exist</Tip>
      <Tip id={tipDrag}>{isSyncing ? "Sorting disabled during sync" : "Drag to reorder"}</Tip>
      <Tip id={tipRemove}>Remove this entry</Tip>

      {/* stays mounted while closed (see popover/PopoverModal.tsx) */}
      <Modal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        header="Remove this entry?"
        width="560px"
        animation="fade"
        onToggle={(isOpen) => {
          if (isOpen) removeNoButton.current?.focus();
        }}
        footer={
          <>
            <button ref={removeNoButton} type="button" className="secondary" onClick={() => setIsModalOpen(false)}>
              No
            </button>
            <button
              type="button"
              style={DANGER_BUTTON}
              onClick={() => {
                setIsModalOpen(false);
                onRemove(index);
              }}
            >
              Yes
            </button>
          </>
        }
      >
        <p>The entry is removed from the configuration file. No folder and no file on the disk is touched.</p>
        <p className="row-remove-details">
          Source: <code>{item.source || "not set"}</code>
          <br />
          Destination: <code>{item.target || "not set"}</code>
          <br />
          Delete enabled: {item.delete ? "yes" : "no"}
        </p>
      </Modal>
    </div>
  );
};

export default RowCRUDComponent;
