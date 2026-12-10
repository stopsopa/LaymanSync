import { type FC } from "react";
import type { RowState, RowPreflight, BatchSummary } from "./Wizard";
import type { MainOptionalTypes } from "../../tools/commonTypes";
import { moveItem } from "../tools/moveItem";

type LogicComponentProps = {
  toConfig: () => void;
  isSyncing: boolean;
  rowStates: Record<number, RowState>;
  dirExistence: Record<number, { source: boolean; target: boolean }>;
  // result of the pre-flight checks per entry (problems block Start)
  preflight: Record<number, RowPreflight>;
  canStart: boolean;
  problemsCount: number;
  // called before every change of the list of entries, results of the previous run are dropped then
  onConfigMutated: () => void;
  onStart: () => void;
  // kills the running rclone, entries after it are not started
  onStop: () => void;
  isStopping: boolean;
  // result of the last batch, null while there is none
  summary: BatchSummary | null;
  onReset: () => void;
};

import { useConfigManager } from "../tools/ConfigManager";
import RowCRUDComponent from "./RowCRUDComponent";
import { Tip, tipTarget, useTipId } from "./Tip";
import { DANGER_BUTTON } from "./StartConfirmation";

const LogicComponent: FC<LogicComponentProps> = ({
  toConfig: _toConfig,
  isSyncing,
  rowStates,
  dirExistence,
  preflight,
  canStart,
  problemsCount,
  onConfigMutated,
  onStart,
  onStop,
  isStopping,
  summary,
  onReset,
}) => {
  const { path, data, setConfig: writeConfig } = useConfigManager();

  // rclone copy for everything, or rclone sync (= with delete) for at least one entry
  const startLabel = data.some((o) => o.delete) ? "Start Sync" : "Start Copy";

  const tipReset = useTipId();
  const tipStart = useTipId();
  const tipStop = useTipId();

  const startDisabled = isSyncing || data.length === 0 || !canStart;

  const setConfig = (newData: MainOptionalTypes[]) => {
    onConfigMutated();
    return writeConfig(newData);
  };

  const handleAddItem = () => {
    if (isSyncing) return;
    const newItem = {
      source: "",
      target: "",
      delete: false,
    };
    setConfig([newItem, ...data]);
  };

  const handleRemoveItem = (index: number) => {
    if (isSyncing) return;
    const newData = data.filter((_, i: number) => i !== index);
    setConfig(newData);
  };

  const handleUpdateItem = (index: number, updates: Partial<MainOptionalTypes>) => {
    if (isSyncing) return;
    const newData = [...data];
    newData[index] = { ...newData[index], ...updates };
    setConfig(newData);
  };

  const handleMoveItem = (dragIndex: number, hoverIndex: number) => {
    if (isSyncing) return;
    const newData = moveItem(data, dragIndex, hoverIndex);
    if (newData === null) return; // invalid indexes or nothing to move - never touch the config
    setConfig(newData);
  };

  return (
    <div className="wizard-step-content" style={{ padding: "20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <div>
          <h3 className="section-title" style={{ margin: 0 }}>
            Sync Configurations
          </h3>
          <p style={{ margin: "5px 0 0 0" }}>
            <strong>Source of truth:</strong> {path || "No file selected"}
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <button type="button" onClick={handleAddItem} disabled={isSyncing}>
            + Add New Entry
          </button>
        </div>
      </div>

      {summary && (
        <div
          role="status"
          className={`batch-summary ${summary.failed > 0 ? "failed" : summary.stopped + summary.skipped > 0 ? "stopped" : "ok"}`}
        >
          <strong>Finished:</strong> {summary.done} succeeded
          {summary.failed > 0 && <>, {summary.failed} failed</>}
          {summary.stopped > 0 && <>, {summary.stopped} stopped</>}
          {summary.skipped > 0 && <>, {summary.skipped} not started</>}
          {summary.failed > 0 && <>. The reason is in red in each failed entry.</>}
        </div>
      )}

      <div className="config-list-container" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {data.length === 0 ? (
          <div
            style={{
              padding: "40px",
              textAlign: "center",
              background: "#f9f9f9",
              borderRadius: "8px",
              border: "2px dashed #ddd",
              color: "#888",
            }}
          >
            No configuration entries found in this file. Click "Add New Entry" to get started.
          </div>
        ) : (
          data.map((item, index: number) => (
            <RowCRUDComponent
              key={index}
              item={item}
              index={index}
              onUpdate={handleUpdateItem}
              onRemove={handleRemoveItem}
              onMove={handleMoveItem}
              isSyncing={isSyncing}
              state={rowStates[index]}
              dirExistence={dirExistence[index]}
              preflight={preflight[index]}
            />
          ))
        )}
      </div>

      <div
        style={{
          marginTop: "30px",
          borderTop: "1px solid #eee",
          paddingTop: "20px",
          display: "flex",
          justifyContent: "flex-end",
          gap: "12px",
          alignItems: "center",
          position: "relative",
        }}
      >
        {!isSyncing && problemsCount > 0 && (
          <div role="alert" style={{ marginRight: "auto", color: "#d93025", fontSize: "0.9rem", fontWeight: 600 }}>
            {problemsCount === 1 ? "1 entry has" : `${problemsCount} entries have`} a problem (described in red in the
            entry). Fix it to enable Start.
          </div>
        )}
        {/* wrappers: a disabled button ignores the mouse, the tooltip has to work then too */}
        <span {...tipTarget(tipReset)} style={{ display: "inline-block" }}>
          <button type="button" className="secondary" onClick={onReset} disabled={isSyncing}>
            Reset
          </button>
        </span>
        <Tip id={tipReset}>
          Clears all sync progress, logs, and status from the previous run to allow a fresh start or new changes. It
          also re-evaluates whether source and target folders exist.
        </Tip>

        {isSyncing && (
          <>
            <span {...tipTarget(tipStop)} style={{ display: "inline-block" }}>
              <button
                type="button"
                onClick={onStop}
                disabled={isStopping}
                style={{ ...DANGER_BUTTON, minWidth: "100px" }}
              >
                {isStopping ? "Stopping..." : "Stop"}
              </button>
            </span>
            <Tip id={tipStop}>
              Stops the entry which is running now (rclone is terminated, files already copied stay) and does not start
              the entries after it.
            </Tip>
          </>
        )}

        <span {...tipTarget(tipStart)} style={{ display: "inline-block" }}>
          <button type="button" onClick={onStart} disabled={startDisabled} style={{ minWidth: "140px" }}>
            {isSyncing ? "Syncing..." : startLabel}
          </button>
        </span>
        <Tip id={tipStart}>
          Launches the rclone sync/copy process for all directories defined in the configuration file.
        </Tip>
      </div>
    </div>
  );
};

export default LogicComponent;
