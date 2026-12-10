import { useState, useRef, useEffect, useId } from "react";
import type { FC } from "react";
import type { MainOptionalTypes } from "../../tools/commonTypes";
import DropzoneDirectory from "./DropzoneDirectory";
import { Modal } from "./popover/PopoverModal.tsx";
import { DANGER_BUTTON } from "./StartConfirmation";
import { Tip, tipTarget, useTipId } from "./Tip";
import { LogView, LogCount } from "./LogView";
import type { RowState, RowPreflight } from "./Wizard";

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
  const [isLogsExpanded, setIsLogsExpanded] = useState(false);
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

  // Auto-expand logs when sync starts or ends, collapse on reset
  useEffect(() => {
    if (
      state?.status === "running" ||
      state?.status === "done" ||
      state?.status === "error" ||
      state?.status === "stopped"
    ) {
      setIsLogsExpanded(true);
    } else if (!state || state.status === "waiting") {
      setIsLogsExpanded(false);
    }
  }, [state?.status]);

  const progressPercent =
    state?.status === "done" || state?.status === "error" ? "100%" : state?.progress?.progressPercentHuman || "0%";
  const statusLabel = () => {
    if (!state) return "WAITING IN QUEUE";
    if (state.status === "running") return `SYNCING: ${progressPercent}`;
    if (state.status === "done") return `FINISHED (${state.duration || "0s"})`;
    if (state.status === "error") return "ERROR OCCURRED";
    if (state.status === "stopped") return `STOPPED BY USER AT ${state.progress?.progressPercentHuman || "0%"}`;
    if (state.status === "skipped") return "SKIPPED - NOT STARTED";
    return "WAITING IN QUEUE";
  };

  const getProgressColor = () => {
    if (state?.status === "done") return "var(--aws-green)";
    if (state?.status === "error") return "var(--aws-red)";
    if (state?.status === "stopped") return "#b06000";
    return "var(--aws-blue)";
  };

  const renderExistenceIcon = (exists: boolean | undefined, path: string | undefined) => {
    if (!path) return null;
    const color = exists ? "#188038" : "#d93025";

    return (
      <span
        tabIndex={0}
        {...tipTarget(exists ? tipExists : tipMissing)}
        style={{ color, display: "flex", alignItems: "center", padding: "0 4px", cursor: "help" }}
      >
        {exists ? (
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
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        ) : (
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
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        )}
      </span>
    );
  };

  return (
    <div
      ref={cardRef}
      className={`config-item-card ${isDraggingOver ? "dragging-over" : ""}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        background: "rgba(255, 255, 255, 0.9)",
        backdropFilter: "blur(10px)",
        padding: "10px 15px",
        borderRadius: "12px",
        border: `1px solid ${
          state?.status === "error"
            ? "#d93025" // Vibrant red border for errors
            : isDraggingOver
              ? "#1a73e8"
              : "rgba(224, 224, 224, 0.5)"
        }`,
        boxShadow:
          state?.status === "error"
            ? "0 0 12px rgba(217, 48, 37, 0.2), 0 4px 16px rgba(0, 0, 0, 0.1)" // Red glow for errors
            : "0 4px 16px rgba(0, 0, 0, 0.05)",
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        transition: "all 0.2s ease",
        position: "relative",
        opacity: isSyncing && state?.status === "waiting" ? 0.7 : 1,
      }}
    >
      <div style={{ display: "flex", gap: "10px", alignItems: "stretch" }}>
        {/* DRAG HANDLE */}
        <div
          draggable={!isSyncing}
          onDragStart={handleDragStart}
          {...tipTarget(tipDrag)}
          style={{
            width: "20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: isSyncing ? "not-allowed" : "grab",
            color: "#ccc",
            background: "rgba(0,0,0,0.02)",
            borderRadius: "6px",
            border: "1px solid rgba(0,0,0,0.03)",
          }}
        >
          <svg width="12" height="20" viewBox="0 0 12 20" fill="currentColor">
            <circle cx="2" cy="2" r="1.5" />
            <circle cx="2" cy="8" r="1.5" />
            <circle cx="2" cy="14" r="1.5" />
            <circle cx="10" cy="2" r="1.5" />
            <circle cx="10" cy="8" r="1.5" />
            <circle cx="10" cy="14" r="1.5" />
          </svg>
        </div>

        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px", minWidth: "0" }}>
          {/* FIRST ROW: SOURCE */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ flex: 1, minWidth: "0" }}>
              <label
                style={{
                  fontSize: "0.65rem",
                  fontWeight: "600",
                  color: "#666",
                  marginBottom: "2px",
                  display: "block",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                }}
              >
                Source Directory
              </label>
              <DropzoneDirectory
                onChange={(path) => onUpdate(index, { source: path })}
                disabled={isSyncing}
                style={{
                  minHeight: "34px",
                  padding: "2px 12px",
                  fontSize: "0.85rem",
                  borderRadius: "8px",
                  background: isSyncing ? "rgba(0,0,0,0.05)" : "rgba(0,0,0,0.02)",
                  border: "1px dashed rgba(0,0,0,0.1)",
                  cursor: isSyncing ? "not-allowed" : "pointer",
                }}
              >
                <div
                  style={{
                    fontSize: "0.8rem",
                    color: item.source ? "#333" : "#999",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.source || "Select source directory (click or drag & drop)..."}
                </div>
              </DropzoneDirectory>
            </div>
            <div style={{ marginTop: "16px", alignSelf: "center" }}>
              {renderExistenceIcon(dirExistence?.source, item.source)}
            </div>
            <button
              onClick={handleRevealSource}
              disabled={!item.source || isSyncing || !dirExistence?.source}
              type="button"
              className="secondary"
              style={{ marginTop: "16px", whiteSpace: "nowrap" }}
            >
              Reveal in Finder
            </button>
          </div>

          {/* SECOND ROW: DESTINATION */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ flex: 1, minWidth: "0" }}>
              <label
                style={{
                  fontSize: "0.65rem",
                  fontWeight: "600",
                  color: "#666",
                  marginBottom: "2px",
                  display: "block",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                }}
              >
                Destination Directory
              </label>
              <DropzoneDirectory
                onChange={(path) => onUpdate(index, { target: path })}
                disabled={isSyncing}
                style={{
                  minHeight: "34px",
                  padding: "2px 12px",
                  fontSize: "0.85rem",
                  borderRadius: "8px",
                  background: isSyncing ? "rgba(0,0,0,0.05)" : "rgba(0,0,0,0.02)",
                  border: "1px dashed rgba(0,0,0,0.1)",
                  cursor: isSyncing ? "not-allowed" : "pointer",
                }}
              >
                <div
                  style={{
                    fontSize: "0.8rem",
                    color: item.target ? "#333" : "#999",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.target || "Select destination directory (click or drag & drop)..."}
                </div>
              </DropzoneDirectory>
            </div>
            <div style={{ marginTop: "16px", alignSelf: "center" }}>
              {renderExistenceIcon(dirExistence?.target, item.target)}
            </div>
            <button
              onClick={handleRevealTarget}
              disabled={!item.target || isSyncing || !dirExistence?.target}
              type="button"
              className="secondary"
              style={{ marginTop: "16px", whiteSpace: "nowrap" }}
            >
              Reveal in Finder
            </button>
          </div>
        </div>
      </div>

      {/* THIRD ROW: DELETE FLAG */}
      <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "8px 0" }}>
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
        <div style={{ display: "flex", flexDirection: "column", gap: "2px", fontSize: "0.82rem", fontWeight: 600 }}>
          {preflight.problems.map((text, i) => (
            <div key={`p${i}`} role="alert" style={{ color: "#d93025", overflowWrap: "anywhere" }}>
              ✕ {text}
            </div>
          ))}
          {preflight.warnings.map((text, i) => (
            <div key={`w${i}`} style={{ color: "#b06000", overflowWrap: "anywhere" }}>
              ⚠ {text}
            </div>
          ))}
        </div>
      )}

      {/* FOURTH ROW: PROGRESS BAR & REMOVE */}
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <div
          style={{
            flex: 1,
            height: "28px",
            background: state?.status === "error" ? "rgba(217, 48, 37, 0.15)" : "#e8eaed",
            borderRadius: "4px",
            overflow: "hidden",
            position: "relative",
            border: `1px solid ${
              state?.status === "error"
                ? "var(--aws-red)"
                : state?.status === "running"
                  ? "var(--aws-blue)"
                  : "var(--aws-border)"
            }`,
          }}
        >
          <div
            style={{
              width: state?.status === "error" ? "100%" : progressPercent,
              height: "100%",
              background: getProgressColor(),
              transition: "width 0.5s ease, background 0.3s ease",
            }}
          />
          <span
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              fontSize: "0.75rem",
              color: "#ffffff",
              fontWeight: "800",
              textTransform: "uppercase",
              letterSpacing: "1px",
              // text-shadow ensures visibility on both bright and dark backgrounds
              textShadow: "0px 0px 4px rgba(0, 0, 0, 0.8), 0px 1px 2px rgba(0, 0, 0, 0.9)",
              whiteSpace: "nowrap",
            }}
          >
            {statusLabel()}
          </span>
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
        <div role="alert" style={{ color: "#d93025", fontSize: "0.85rem", fontWeight: 600, overflowWrap: "anywhere" }}>
          {state.error.split("\n")[0]}
        </div>
      )}

      {/* FIFTH ROW: LOG TOGGLE */}
      <div style={{ display: "flex", justifyContent: "flex-start", marginTop: "2px" }}>
        <button
          type="button"
          className="secondary"
          onClick={() => setIsLogsExpanded(!isLogsExpanded)}
          style={{ gap: "4px", fontSize: "12px", lineHeight: "24px", padding: "0 8px" }}
        >
          {isLogsExpanded ? "▼ Hide Logs" : "▶ Show Logs"}
          <LogCount index={index} />
        </button>
      </div>

      {/* LOG SECTION */}
      {isLogsExpanded && (
        <div
          style={{
            marginTop: "4px",
            background: "#1e1e1e",
            borderRadius: "6px",
            border: "1px solid #333",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            height: `${logHeight}px`,
            position: "relative",
          }}
        >
          <pre
            ref={scrollRef}
            style={{
              flex: 1,
              margin: 0,
              padding: "8px 12px 16px 12px", // Extra bottom padding for handle
              color: "#eee",
              fontSize: "0.75rem",
              fontFamily: "'Menlo', 'Monaco', 'Consolas', 'Courier New', monospace",
              whiteSpace: "pre-wrap",
              wordBreak: "break-all",
              overflowY: "auto",
              lineHeight: "1.4",
            }}
          >
            <LogView
              index={index}
              scrollRef={scrollRef}
              placeholder={!state || state.status === "waiting" ? "Waiting in queue..." : "Initializing..."}
            />
            {state?.error && (
              <div style={{ color: "#f28b82", marginTop: "8px", fontWeight: "bold" }}>
                {state.status === "stopped" ? "" : "ERROR: "}
                {state.error}
              </div>
            )}
          </pre>
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              isResizingRef.current = true;
              document.body.style.cursor = "ns-resize";
              document.body.style.userSelect = "none";
            }}
            style={{
              height: "10px",
              background: "var(--aws-bg-light)",
              borderTop: "1px solid var(--aws-border)",
              cursor: "ns-resize",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              transition: "all 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--aws-border)";
              const grip = e.currentTarget.firstChild as HTMLElement;
              if (grip) grip.style.background = "var(--aws-text-dark)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "var(--aws-bg-light)";
              const grip = e.currentTarget.firstChild as HTMLElement;
              if (grip) grip.style.background = "var(--aws-text-light)";
            }}
          >
            <div
              style={{
                width: "40px",
                height: "2px",
                background: "var(--aws-text-light)",
                borderRadius: "2px",
                boxShadow: "0 1px 0 rgba(255,255,255,0.8)",
                transition: "all 0.2s ease",
              }}
            />
          </div>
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
        <p style={{ overflowWrap: "anywhere" }}>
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
