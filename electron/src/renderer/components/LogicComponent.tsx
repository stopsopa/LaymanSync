import { type FC } from "react";
import type { RowState, RowPreflight, BatchSummary } from "./Wizard";
import type { MainOptionalTypes } from "../../tools/commonTypes";
import { moveItem } from "../tools/moveItem";
import { describeDeleted } from "../tools/logLines";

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
  // the same batch with rclone --dry-run: shows what would be copied and deleted, changes nothing
  onPreview: () => void;
  // kills the running rclone, entries after it are not started
  onStop: () => void;
  isStopping: boolean;
  // result of the last batch, null while there is none
  summary: BatchSummary | null;
  onReset: () => void;
};

import { useConfigManager } from "../tools/ConfigManager";
import RowCRUDComponent from "./RowCRUDComponent";
import { Tip } from "./Tip";
import { tipTarget, useTipId } from "./tipTarget";
import { DANGER_BUTTON } from "./StartConfirmation";

const LogicComponent: FC<LogicComponentProps> = ({
  isSyncing,
  rowStates,
  dirExistence,
  preflight,
  canStart,
  problemsCount,
  onConfigMutated,
  onStart,
  onPreview,
  onStop,
  isStopping,
  summary,
  onReset,
}) => {
  const { path, data, setConfig: writeConfig } = useConfigManager();

  // rclone copy for everything, or rclone sync (= with delete) for at least one entry
  const startLabel = data.some((o) => o.delete) ? "Start Sync" : "Start Copy";

  const deletedText = summary ? describeDeleted(summary.deletedFiles, summary.deletedDirectories) : "";

  const tipReset = useTipId();
  const tipStart = useTipId();
  const tipStop = useTipId();
  const tipPreview = useTipId();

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
    <div className="logic-root">
      <div className="logic-scroll">
        <div className="logic-header">
          <div>
            <h3 className="section-title">Sync Configurations</h3>
            <p>
              Source of truth: <code>{path || "No file selected"}</code>
            </p>
          </div>
          <button type="button" onClick={handleAddItem} disabled={isSyncing} style={{ flexShrink: 0 }}>
            + Add New Entry
          </button>
        </div>

        {summary && (
          <div
            role="status"
            className={`batch-summary ${summary.failed > 0 ? "failed" : summary.stopped + summary.skipped > 0 ? "stopped" : "ok"}`}
          >
            <strong>{summary.preview ? "Preview finished, nothing was changed:" : "Finished:"}</strong> {summary.done}{" "}
            {summary.preview ? "would succeed" : "succeeded"}
            {summary.failed > 0 && <>, {summary.failed} failed</>}
            {summary.stopped > 0 && <>, {summary.stopped} stopped</>}
            {summary.skipped > 0 && <>, {summary.skipped} not started</>}
            {summary.failed > 0 && <>. The reason is in red in each failed entry.</>}
            {deletedText && (
              <div className="batch-summary-deleted">
                {summary.preview ? "Would be deleted" : "Deleted"} from the destinations: {deletedText}. The lines are
                red in the logs of the entries.
              </div>
            )}
          </div>
        )}

        <div className="config-list-container">
          {data.length === 0 ? (
            <div className="logic-empty">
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
      </div>

      <div className="logic-actions">
        {!isSyncing && problemsCount > 0 && (
          <div role="alert" className="logic-actions-problem">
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

        <span {...tipTarget(tipPreview)} style={{ display: "inline-block" }}>
          <button type="button" className="secondary" onClick={onPreview} disabled={startDisabled}>
            Preview (dry run)
          </button>
        </span>
        <Tip id={tipPreview}>
          Runs all entries without changing anything: the log of each entry lists what would be copied and, with delete
          enabled, what would be deleted.
        </Tip>

        <span {...tipTarget(tipStart)} style={{ display: "inline-block" }}>
          <button type="button" onClick={onStart} disabled={startDisabled} style={{ minWidth: "140px" }}>
            {isSyncing ? "Running..." : startLabel}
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
