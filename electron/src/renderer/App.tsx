import { useState, useEffect } from 'react';
import './App.css';
import DirectorySelector from './components/DirectorySelector';
import DirectoryDisplay from './components/DirectoryDisplay';
import DeleteModeToggle from './components/DeleteModeToggle';
import SyncProgress from './components/SyncProgress';
import LogViewer from './components/LogViewer';
import Footer from './components/Footer';
import StatusModal from './components/StatusModal';

import type { ProgressData } from '../shared/ipc';

function App() {
  const [sourceDir, setSourceDir] = useState<string | null>(null);
  const [destinationDir, setDestinationDir] = useState<string | null>(null);
  const [deleteMode, setDeleteMode] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [completionStatus, setCompletionStatus] = useState<'success' | 'error' | null>(null);
  const [completionMessage, setCompletionMessage] = useState<string | null>(null);
  const [completionDuration, setCompletionDuration] = useState<string | null>(null);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [wasCancelled, setWasCancelled] = useState(false);

  // Set up IPC event listeners
  useEffect(() => {
    const unsubProgress = window.electronAPI.onSyncProgress((data) => {
      setProgress(data);
    });

    const unsubLog = window.electronAPI.onSyncLog((line) => {
      setLogs(prev => [...prev, line]);
    });

    const unsubEnd = window.electronAPI.onSyncEnd((result) => {
      setCompletionDuration(result.duration);
      setWasCancelled(result.cancelled === true);
      setIsCancelling(false);
      if (result.error) {
        setCompletionStatus('error');
        setCompletionMessage(result.error);
      } else {
        setCompletionStatus('success');
        setCompletionMessage(`The ${deleteMode ? 'sync' : 'copy'} operation completed successfully.`);
      }
      setShowStatusModal(true);
      setIsProcessing(false);
    });

    return () => {
      unsubProgress();
      unsubLog();
      unsubEnd();
    };
  }, [deleteMode]); // Added deleteMode to dependencies to ensure correct label in message

  const resetState = () => {
    setProgress(null);
    setLogs([]);
    setCompletionStatus(null);
    setCompletionMessage(null);
    setCompletionDuration(null);
    setShowStatusModal(false);
    setIsCancelling(false);
    setWasCancelled(false);
  };

  const handleSourceDrop = (path: string) => {
    if (isProcessing) return;
    resetState();
    setSourceDir(path);
  };

  const handleDestinationDrop = (path: string) => {
    if (isProcessing) return;
    resetState();
    setDestinationDir(path);
  };

  const handleDeleteModeChange = (enabled: boolean) => {
    if (isProcessing) return;
    setDeleteMode(enabled);
  };

  const handleShowInFinder = (path: string) => {
    window.electronAPI.revealDirectory(path);
  };

  const handleStart = async () => {
    if (!sourceDir || !destinationDir) return;

    resetState();
    setIsProcessing(true);

    // Start the actual rclone operation via IPC
    window.electronAPI.startSync({
      sourceDir,
      destinationDir,
      deleteMode,
    });
  };

  const handleCancel = () => {
    if (!isProcessing || isCancelling) return;
    setIsCancelling(true);
    window.electronAPI.cancelSync();
  };

  const canStart = !isProcessing && sourceDir !== null && destinationDir !== null;

  return (
    <div className="app-container">
      <div className="app-content">
        {/* Section 1: Manual Selectors */}
        {!isProcessing && (
          <div className="manual-selectors">
            <DirectorySelector
              label="source directory"
              path={sourceDir}
              onDrop={handleSourceDrop}
              disabled={isProcessing}
            />
            <DirectorySelector
              label="destination directory"
              path={destinationDir}
              onDrop={handleDestinationDrop}
              disabled={isProcessing}
            />
          </div>
        )}

        {/* Section 2: Directory Display */}
        <DirectoryDisplay
          sourceDir={sourceDir}
          destinationDir={destinationDir}
          onShowInFinder={handleShowInFinder}
        />

        {/* Section 3: Delete Mode Toggle */}
        <DeleteModeToggle
          deleteMode={deleteMode}
          onChange={handleDeleteModeChange}
          disabled={isProcessing}
        />

        {/* Section 4: Progress Bar and Start Button */}
        <SyncProgress
          isProcessing={isProcessing}
          deleteMode={deleteMode}
          progress={progress}
          onStart={handleStart}
          onCancel={handleCancel}
          isCancelling={isCancelling}
          canStart={canStart}
          completionStatus={completionStatus}
          completionDuration={completionDuration}
        />

        {/* Section 5: Log Viewer */}
        <LogViewer logs={logs} />
      </div>

      {/* Footer */}
      <Footer />

      {/* Status Modal (Success or Error) */}
      {showStatusModal && completionStatus && completionMessage && (
        <StatusModal
          type={completionStatus}
          title={completionStatus === 'success' ? 'Completed Successfully' : wasCancelled ? 'Operation Cancelled' : 'Operation Failed'}
          message={completionMessage}
          duration={completionDuration || undefined}
          onClose={() => setShowStatusModal(false)}
        />
      )}
    </div>
  );
}

export default App;
