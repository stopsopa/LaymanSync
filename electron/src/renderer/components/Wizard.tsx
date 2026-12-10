import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import "./Wizard.css";
import ConfigComponent from "./ConfigComponent";
import LogicComponent from "./LogicComponent";
import clsx from "clsx";
import { useConfigManager } from "../tools/ConfigManager";
import type { MainTypes, ProgressData, DriveCompressionOptions } from "../../tools/commonTypes";
import driveCompressionMultiple from "../tools/driveCompressionMultiple";
import { logStore } from "../tools/logStore";
import StartConfirmation, { type DestructiveEntry } from "./StartConfirmation";

// stopped: killed by the Stop button. skipped: never started, because the batch was stopped before it
export type RowStatus = "waiting" | "running" | "done" | "error" | "stopped" | "skipped";

// the same text main.ts sends in sync:end for a job killed by the Stop button
const STOPPED_BY_USER = "Stopped by user";

// result of the last batch, shown above the list of entries
export type BatchSummary = {
  done: number;
  failed: number;
  stopped: number;
  skipped: number;
  preview: boolean;
  // of all entries together. In a preview: what would be deleted
  deletedFiles: number;
  deletedDirectories: number;
};

export type RowPreflight = { problems: string[]; warnings: string[] };

export type RowState = {
  progress: ProgressData | null;
  // the log itself is NOT here: it lives in tools/logStore.ts, outside of React state (SC-08)
  status: RowStatus;
  // the row belongs to a preview (rclone --dry-run): nothing was copied nor deleted
  preview?: boolean;
  error?: string | null;
  duration?: string;
};

function Wizard() {
  const { path: configFile, setPath: setConfigFile, data: config, error: configError } = useConfigManager();

  const [configWizardStepState, setConfigWizardStep] = useState(true);
  // An invalid config file can never be executed - always fall back to step 1 where the reason is shown
  const configUsable = Boolean(configFile) && !configError;
  const configWizardStep = configWizardStepState || !configUsable;
  const [isSyncing, setIsSyncing] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [rowStates, setRowStates] = useState<Record<number, RowState>>({});
  const [dirExistence, setDirExistence] = useState<Record<number, { source: boolean; target: boolean }>>({});

  const [preflight, setPreflight] = useState<Record<number, RowPreflight>>({});
  // false until the first answer for the current config arrives - Start stays blocked till then
  const [preflightReady, setPreflightReady] = useState(false);
  const validationRequest = useRef(0);

  /**
   * Existence icons + pre-flight checks (SC-04) of all entries.
   * Returns the checks when no entry has a problem (= the batch can be started), otherwise null.
   */
  const validateDirectories = useCallback(async (): Promise<Record<number, RowPreflight> | null> => {
    const request = ++validationRequest.current;
    const api = window.electronAPI;

    const existence = await Promise.all(
      config.map(async (item) => ({
        source: item.source ? await api.directoryExists(item.source) : false,
        target: item.target ? await api.directoryExists(item.target) : false,
      })),
    );
    const checks = await api.preflight(config.map((o) => ({ source: o.source, target: o.target, delete: o.delete })));

    const byIndex: Record<number, RowPreflight> = Object.fromEntries(
      checks.map((c) => [c.index, { problems: c.problems, warnings: c.warnings }]),
    );
    const result = checks.every((c) => c.problems.length === 0) ? byIndex : null;

    // a newer validation was started in the meantime (config edited again) - its answer wins
    if (request !== validationRequest.current) return result;

    setDirExistence(Object.fromEntries(existence.map((e, i) => [i, e])));
    setPreflight(byIndex);
    setPreflightReady(true);

    return result;
  }, [config]);

  // Validate on mount and whenever config changes (this covers "Add New Entry" and editing)
  useEffect(() => {
    validateDirectories();
  }, [config, validateDirectories]);

  // A drive connected (or a folder created) while the app was in the background:
  // check again when the window gets the focus back, so a blocked Start unblocks by itself
  useEffect(() => {
    const onFocus = () => {
      if (!isSyncing) validateDirectories();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isSyncing, validateDirectories]);

  const problemsCount = Object.values(preflight).filter((p) => p.problems.length > 0).length;

  // SC-03: results of the previous run are keyed by position in the list. Once the list is edited
  // (add / remove / reorder / change of an entry) they would show on the wrong entries - drop them.
  const clearResults = useCallback(() => {
    logStore.clear();
    setRowStates({});
    setIsFinished(false);
  }, []);

  function selectLogicView() {
    if (configUsable) {
      setConfigWizardStep(false);
    }
  }

  // SC-05: entries with delete enabled, listed in the confirmation dialog. The list is kept
  // after the dialog is closed, so its content does not disappear during the closing animation.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmEntries, setConfirmEntries] = useState<DestructiveEntry[]>([]);

  // Start button: checks first, then the confirmation when anything is going to be deleted
  const requestStart = async () => {
    if (isSyncing || confirmOpen || !configUsable) return;

    // Validate directories before starting - nothing is started when any entry has a problem
    // (the problems are shown in the cards)
    const checks = await validateDirectories();
    if (!checks) return;

    const destructive: DestructiveEntry[] = config.flatMap((o, index) =>
      o.delete
        ? [{ index, source: o.source || "", target: o.target || "", warnings: checks[index]?.warnings || [] }]
        : [],
    );

    if (destructive.length === 0) {
      startSync();
      return;
    }

    setConfirmEntries(destructive);
    setConfirmOpen(true);
  };

  // SC-06: Stop button. The ref is read by the loop over entries, the state is for the button
  const stopRequested = useRef(false);
  const [isStopping, setIsStopping] = useState(false);

  const stopSync = () => {
    if (!isSyncing || stopRequested.current) return;
    stopRequested.current = true;
    setIsStopping(true);
    window.electronAPI.stopSync();
  };

  // SC-17: Preview = the same batch with rclone --dry-run. No confirmation: nothing can be deleted by it.
  const [isPreview, setIsPreview] = useState(false);

  const requestPreview = async () => {
    if (isSyncing || confirmOpen || !configUsable) return;
    if (!(await validateDirectories())) return;
    startSync(true);
  };

  const startSync = async (preview = false) => {
    if (isSyncing || !configUsable) return;

    setIsPreview(preview);

    stopRequested.current = false;
    setIsStopping(false);
    setIsSyncing(true);
    setIsFinished(false);

    // Initialize states for all rows
    const initialStates: Record<number, RowState> = {};
    config.forEach((_, i: number) => {
      initialStates[i] = {
        progress: null,
        status: "waiting",
        preview,
      };
    });
    logStore.clear();
    setRowStates(initialStates);

    const options = (config as MainTypes[]).map((o: MainTypes, i: number): DriveCompressionOptions => {
      return {
        ...o,
        progressEvent: (data: ProgressData) => {
          setRowStates((prev) => ({
            ...prev,
            [i]: {
              ...prev[i],
              progress: data,
              status: "running",
            },
          }));
        },
        log: (line) => {
          // no React state per chunk of the log: LogView repaints itself from the store
          logStore.append(i, line);
          // returns the same object when the row is already running = no render
          setRowStates((prev) =>
            prev[i]?.status === "running" ? prev : { ...prev, [i]: { ...prev[i], status: "running" } },
          );
        },
        end: (error, duration) => {
          setRowStates((prev) => ({
            ...prev,
            [i]: {
              ...prev[i],
              status: !error ? "done" : error === STOPPED_BY_USER ? "stopped" : "error",
              error: error,
              duration: duration,
            },
          }));
        },
      };
    });

    try {
      await driveCompressionMultiple(options, () => stopRequested.current, preview);
    } catch (e) {
      console.error("Batch sync failed:", e);
    } finally {
      // entries which were never started because of Stop
      setRowStates((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([i, row]) => [i, row.status === "waiting" ? { ...row, status: "skipped" } : row]),
        ),
      );
      setIsStopping(false);
      setIsSyncing(false);
      setIsFinished(true);
    }
  };

  // SC-09: "4 succeeded, 1 failed" after the batch, the tick on step 2 only when everything succeeded
  const summary = useMemo((): BatchSummary | null => {
    if (!isFinished) return null;
    const count = (status: RowStatus) => Object.values(rowStates).filter((row) => row.status === status).length;
    return {
      done: count("done"),
      failed: count("error"),
      stopped: count("stopped"),
      skipped: count("skipped"),
      preview: isPreview,
      // the batch is over: every line of every entry has been counted by the store
      deletedFiles: Object.keys(rowStates).reduce((sum, i) => sum + logStore.get(Number(i)).deletedFiles, 0),
      deletedDirectories: Object.keys(rowStates).reduce(
        (sum, i) => sum + logStore.get(Number(i)).deletedDirectories,
        0,
      ),
    };
  }, [isFinished, rowStates, isPreview]);
  // a preview never gives the tick: nothing was done yet
  const allSucceeded = !!summary && !summary.preview && summary.failed + summary.stopped + summary.skipped === 0;

  const resetSync = () => {
    logStore.clear();
    setRowStates({});
    setIsFinished(false);
    validateDirectories();
  };

  return (
    <div className="wizard-container">
      {/* the two steps, as tabs */}
      <div className="wizard-stepper">
        <div
          className={clsx("wizard-step", {
            completed: !configWizardStep,
            active: configWizardStep,
            disabled: isSyncing,
          })}
          onClick={() => !isSyncing && setConfigWizardStep(true)}
          style={{ cursor: isSyncing ? "not-allowed" : "pointer" }}
        >
          <div className="wizard-dot">{!configWizardStep ? "✓" : "1"}</div>
          <span className="wizard-label">Configure</span>
        </div>

        <div
          className={clsx("wizard-step", {
            completed: isFinished && allSucceeded,
            problem: isFinished && !allSucceeded && !isPreview,
            disabled: !configUsable || isSyncing,
            active: !configWizardStep,
          })}
          onClick={() => !isSyncing && selectLogicView()}
          style={{ cursor: isSyncing || !configUsable ? "not-allowed" : "pointer" }}
        >
          <div className="wizard-dot">{isFinished && !isPreview ? (allSucceeded ? "✓" : "!") : "2"}</div>
          <span className="wizard-label">Execute</span>
        </div>
      </div>

      {/* Step Content Area */}
      <div className="wizard-content">
        <div className="step-body" style={{ flex: 1 }}>
          {configWizardStep ? (
            <ConfigComponent
              toLogic={() => selectLogicView()}
              configFile={configFile}
              configError={configError}
              setConfigFile={setConfigFile}
            />
          ) : (
            <LogicComponent
              toConfig={() => setConfigWizardStep(true)}
              isSyncing={isSyncing}
              rowStates={rowStates}
              dirExistence={dirExistence}
              preflight={preflight}
              canStart={preflightReady && problemsCount === 0}
              problemsCount={problemsCount}
              onConfigMutated={clearResults}
              onStart={requestStart}
              onPreview={requestPreview}
              onStop={stopSync}
              isStopping={isStopping}
              summary={summary}
              onReset={resetSync}
            />
          )}
        </div>
      </div>

      <StartConfirmation
        open={confirmOpen}
        entries={confirmEntries}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          startSync(false);
        }}
      />
    </div>
  );
}

export default Wizard;
