/* eslint-disable react-refresh/only-export-components -- the provider and its hook belong together */
/**
 * React binding of toast.js (+ toast.css): the Google Cloud console look, the API of the Toaster of Blueprint.
 *
 * Once, around the whole application (main.tsx):
 *
 *   import "./popover/toast.css";
 *   import { ToasterContextProvider } from "./popover/ToasterContextProvider.tsx";
 *
 *   createRoot(root).render(
 *     <ToasterContextProvider position="top-right" timeout={5000} maxToasts={5}>
 *       <App />
 *     </ToasterContextProvider>,
 *   );
 *
 * Anywhere inside:
 *
 *   const { show, dismiss, clear, getToasts } = useToaster();
 *
 *   show({ message: "Saved", intent: "success" });
 *   show({ message: <>Deleted <b>3</b> files <button onClick={undo}>Undo</button></>, timeout: 10000 });
 *   const toast = show({ message: "Uploading...", timeout: 0, position: "bottom-left" });
 *   toast.update({ message: <Progress value={50} /> });
 *   toast.dismiss();
 *
 * message can be any React node: it is rendered with a portal, so it has the context of the application
 * (router, store, theme ...) and its handlers work. Every option of toast.js is available (see toast.ts).
 *
 * Settings, the first one which gives it wins: the options of show() > the props of the provider >
 * defaults of toast.js (import { defaults } from "./toast.js") > built in: top-right, 5000 ms.
 * Providers can be nested: each one has its own toaster, useToaster() gives the closest.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { ToasterElement } from "./toast.js";
import type { ToastInstance, ToastOptions, ToasterDefaults } from "./toast.js";

export type {
  Intent,
  Position,
  ToastAction,
  ToastInstance,
  ToasterDefaults,
} from "./toast.js";

/** options of show(): those of toast.js, message can also be a React node */
export type ReactToastOptions = Omit<ToastOptions, "message"> & {
  message?: ReactNode;
};

export type ReactToastInstance = Omit<ToastInstance, "update"> & {
  /** changes the toast in place, message can be a React node */
  update: (options: ReactToastOptions) => ReactToastInstance;
};

export type ToasterContextType = {
  show: (options: ReactToastOptions) => ReactToastInstance;
  /** by key or instance */
  dismiss: (key: string | ToastInstance | ReactToastInstance) => Promise<void>;
  clear: () => Promise<void>;
  /** toasts on the screen, the oldest first */
  getToasts: () => ToastInstance[];
  /** the <popover-toaster> element of this provider (null until the first toast) */
  toaster: ToasterElement | null;
};

const ToasterContext = createContext<ToasterContextType | undefined>(undefined);

export function useToaster(): ToasterContextType {
  const context = useContext(ToasterContext);
  if (!context) {
    throw new Error("useToaster must be used within a ToasterContextProvider");
  }
  return context;
}

/** props: defaults of all toasts of this provider (any option of show() + maxToasts) */
export type ToasterContextProviderProps = ToasterDefaults & {
  children: ReactNode;
};

let counter = 0;

/** text and DOM nodes go to toast.js as they are, the rest is React */
const isReact = (message: ReactNode) =>
  message != null && typeof message !== "string" && !(message instanceof Node);

export function ToasterContextProvider({
  children,
  ...settings
}: ToasterContextProviderProps) {
  const element = useRef<ToasterElement | null>(null);

  // the props of the last render: read by the toaster when a toast is shown
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
    if (element.current) element.current.defaults = settings;
  });

  // React content of the toasts: key -> its container inside of the toast and the node rendered into it
  const [portals, setPortals] = useState<
    Map<string, { container: HTMLElement; node: ReactNode }>
  >(new Map());
  const containers = useRef(new Map<string, HTMLElement>());

  /** the <popover-toaster> of this provider, created with the first toast */
  const getElement = useCallback((): ToasterElement => {
    if (!element.current) {
      element.current = document.createElement("popover-toaster");
      document.body.append(element.current);
    }
    element.current.defaults = settingsRef.current;
    return element.current;
  }, []);

  useEffect(
    () => () => {
      element.current?.remove();
      element.current = null;
    },
    [],
  );

  const show = useCallback(
    // named: update() of an instance calls it again with the key of its toast
    function showToast(options: ReactToastOptions): ReactToastInstance {
      const { message, ...rest } = options;
      let toast: ToastInstance;

      if (isReact(message)) {
        const key = options.key || `react-toast-${++counter}`;
        let container = containers.current.get(key);
        if (!container) {
          container = document.createElement("div");
          container.className = "toast-react";
          containers.current.set(key, container);
        }
        const node = container;
        setPortals((previous) =>
          new Map(previous).set(key, { container: node, node: message }),
        );
        toast = getElement().show({
          ...rest,
          key,
          message: node,
          // after the exit animation: React content goes away together with the toast
          onRemove: () => {
            rest.onRemove?.();
            containers.current.delete(key);
            setPortals((previous) => {
              const next = new Map(previous);
              next.delete(key);
              return next;
            });
          },
        });
      } else {
        toast = getElement().show(options as ToastOptions);
      }

      const instance: ReactToastInstance = {
        key: toast.key,
        element: toast.element,
        get options() {
          return toast.options;
        },
        dismiss: toast.dismiss,
        update: (changes) => showToast({ ...changes, key: toast.key }),
      };
      return instance;
    },
    [getElement],
  );

  const value = useMemo<ToasterContextType>(
    () => ({
      show,
      dismiss: (key) =>
        getElement().dismiss(typeof key === "string" ? key : key.key),
      clear: () => getElement().clear(),
      getToasts: () => getElement().getToasts(),
      get toaster() {
        return element.current;
      },
    }),
    [show, getElement],
  );

  return (
    <ToasterContext.Provider value={value}>
      {children}
      {[...portals].map(([key, { container, node }]) =>
        createPortal(node, container, key),
      )}
    </ToasterContext.Provider>
  );
}
