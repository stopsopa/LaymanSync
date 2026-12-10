import { useEffect, useRef, useState } from "react";
import { logStore } from "../tools/logStore";

/**
 * Shows the log of one entry from logStore (SC-08).
 *
 * The text is written straight to the DOM (textContent), not through React: a new chunk of the log
 * renders no component. Repainted at most every REPAINT_MS, however many chunks arrived in between.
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
  const text = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const paint = () => {
      timer = null;
      if (!text.current) return;
      const scroll = scrollRef.current;
      const atBottom = !scroll || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 30;

      const { lines, dropped } = logStore.get(index);
      text.current.textContent =
        lines.length === 0
          ? placeholder
          : (dropped > 0 ? `... ${dropped} older lines are not shown (the last ${lines.length} are kept) ...\n` : "") +
            lines.join("\n");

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

  // no children: React never touches the text of this element
  return <span ref={text} />;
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
