import { useEffect, useRef, useState } from "react";
import { logStore } from "../tools/logStore";
import { deleteKind, describeDeleted } from "../tools/logLines";
import { planRepaint } from "../tools/logWindow";

/**
 * Shows the log of one entry from logStore (SC-08).
 *
 * The lines are written straight to the DOM, not through React: a new chunk of the log renders no
 * component. One <span> per line, so a line can have its own color (deletions are red). Repainted at most every REPAINT_MS, however many chunks arrived in between.
 * Follows the end of the log only while the user is at the bottom: scrolling up to read stops the following.
 */

const REPAINT_MS = 250;

type LogViewProps = {
  index: number;
  // shown while there is no line yet
  placeholder: string;
  // the scrolling element: the <pre> of the card this component is rendered in
  scrollRef: React.RefObject<HTMLPreElement | null>;
};

export function LogView({ index, placeholder, scrollRef }: LogViewProps) {
  const root = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    // What is in the DOM now, in numbers of lines counted from the first line the entry ever produced:
    // lines [first, end) are rendered. A repaint removes from the top what the store dropped and appends
    // what is new - it never rebuilds the lines which stay.
    let first = 0;
    let end = 0;
    let generation = logStore.getGeneration();
    let notice: HTMLSpanElement | null = null;
    let lines: HTMLSpanElement | null = null;

    const reset = () => {
      root.current?.replaceChildren();
      notice = null;
      lines = null;
      first = 0;
      end = 0;
    };

    const paint = () => {
      timer = null;
      const element = root.current;
      if (!element) return;
      const scroll = scrollRef.current;
      const atBottom = !scroll || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 30;

      const log = logStore.get(index);
      const total = log.dropped + log.lines.length;

      if (log.lines.length === 0) {
        reset();
        element.textContent = placeholder;
      } else {
        // the store was cleared and filled again (new run), or nothing is rendered yet
        if (!lines || generation !== logStore.getGeneration() || total < end || log.dropped < first) {
          generation = logStore.getGeneration();
          reset();
          notice = document.createElement("span");
          notice.className = "log-notice";
          lines = document.createElement("span");
          element.append(notice, lines);
          first = log.dropped;
          end = log.dropped;
        }

        const plan = planRepaint({ first, end }, log.dropped, log.lines.length);

        if (plan.clear) lines!.replaceChildren();
        for (let i = 0; i < plan.removeFromTop && lines!.firstChild; i++) lines!.firstChild.remove();

        if (plan.appendFrom < plan.appendTo) {
          const fragment = document.createDocumentFragment();
          for (let i = plan.appendFrom; i < plan.appendTo; i++) {
            const text = log.lines[i - log.dropped] ?? "";
            const line = document.createElement("span");
            // textContent: a name of a file is never interpreted as markup
            line.textContent = text;
            // red: a deleted file or directory (in a preview: one which would be deleted)
            line.className = deleteKind(text) ? "log-line is-delete" : "log-line";
            fragment.append(line);
          }
          lines!.append(fragment);
        }
        first = log.dropped;
        end = total;

        notice!.textContent =
          log.dropped > 0
            ? `... ${log.dropped} older lines are not shown (the last ${log.lines.length} are kept) ...`
            : "";
      }

      if (scroll && atBottom) scroll.scrollTop = scroll.scrollHeight;
    };

    paint();
    const unsubscribe = logStore.subscribe(index, () => {
      if (timer === null) timer = setTimeout(paint, REPAINT_MS);
    });

    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [index, placeholder, scrollRef]);

  // no children: React never touches the content of this element
  return <span ref={root} />;
}

/**
 * "would delete 3 files and 1 folder" / "deleted ..." of one entry, in red. Nothing when nothing was deleted.
 * Counted over the whole run (logStore), refreshed at most twice per second while the entry runs.
 */
export function DeletedCount({ index, preview }: { index: number; preview: boolean }) {
  const [text, setText] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const update = () => {
      timer = null;
      const log = logStore.get(index);
      setText(describeDeleted(log.deletedFiles, log.deletedDirectories));
    };
    update();
    const unsubscribe = logStore.subscribe(index, () => {
      if (timer === null) timer = setTimeout(update, 500);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [index]);

  if (!text) return null;

  return (
    <span className="row-deleted">
      {preview ? "would delete" : "deleted"} {text}
    </span>
  );
}

/** " (1234)" - number of lines the entry produced so far, refreshed at most twice per second */
export function LogCount({ index }: { index: number }) {
  const [count, setCount] = useState(() => logStore.total(index));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const update = () => {
      timer = null;
      setCount(logStore.total(index));
    };
    update();
    const unsubscribe = logStore.subscribe(index, () => {
      if (timer === null) timer = setTimeout(update, 500);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [index]);

  return count > 0 ? <> ({count})</> : null;
}
