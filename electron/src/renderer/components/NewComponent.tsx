import { useEffect } from "react";
import Wizard from "./Wizard";
import ErrorBoundary from "./ErrorBoundary";
import "./NewComponent.css";

function NewComponent() {
  // A file/folder dropped outside of any dropzone must do nothing
  // (by default the browser would navigate the window away from the app to show that file).
  // Dropzones and row reordering call preventDefault() themselves, so they are not affected.
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
    };
    const onDrop = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  return (
    <div className="new-component-container">
      <div className="new-layout-content">
        <ErrorBoundary>
          <Wizard />
        </ErrorBoundary>
      </div>
    </div>
  );
}

export default NewComponent;
