import { useSyncExternalStore } from "react";

/**
 * true while something is being dragged over the window (the dropzones highlight themselves then).
 *
 * One set of window listeners for the whole app, shared by every dropzone. Before, every dropzone
 * (two per entry + one for the config) registered three listeners of its own.
 */

let dragging = false;
let counter = 0; // dragenter / dragleave come in pairs for every element the pointer crosses
const subscribers = new Set<() => void>();

function set(value: boolean) {
  if (dragging === value) return;
  dragging = value;
  subscribers.forEach((notify) => notify());
}

const onEnter = (e: DragEvent) => {
  e.preventDefault();
  counter++;
  set(true);
};
const onLeave = (e: DragEvent) => {
  e.preventDefault();
  counter = Math.max(0, counter - 1);
  if (counter === 0) set(false);
};
const onEnd = () => {
  counter = 0;
  set(false);
};

/**
 * For a dropzone which handled the drop itself: it stops the propagation of the event,
 * so the "drop" listener of the window below never hears about it.
 */
export const endGlobalDragging = onEnd;

function subscribe(notify: () => void) {
  if (subscribers.size === 0) {
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onEnd);
    window.addEventListener("dragend", onEnd);
  }
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
    if (subscribers.size === 0) {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onEnd);
      window.removeEventListener("dragend", onEnd);
      onEnd();
    }
  };
}

export function useGlobalDragging(): boolean {
  return useSyncExternalStore(subscribe, () => dragging);
}
