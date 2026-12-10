// GENERATED from toast.ts by popover/scripts/transpile.ts - do not edit, edit the .ts file
/**
 * toast.ts (toast.js) + toast.css - toasts in the style of the Google Cloud console, built on the Popover
 * API. API modelled on the Toaster of Blueprint (show / dismiss / clear / getToasts, keys, intents, actions).
 * React: ToasterContextProvider.tsx next to this file.
 *
 *   <link rel="stylesheet" href="toast.css" />
 *
 *   import { show, dismiss, clear, getToasts, defaults } from "./toast.js";
 *
 *   show({ message: "Saved" });                                    // text (never interpreted as HTML)
 *   show({ html: "<b>Upload</b> failed", intent: "danger" });      // HTML
 *   show({ message: nodeWithMyButtons });                          // any DOM node, its listeners work
 *   show({ message: "Deleted", action: { text: "Undo", onClick: undo } });
 *
 *   const instance = show({ message: "Uploading...", timeout: 0 }); // 0: stays until dismissed
 *   instance.update({ message: "Uploading 50%" });
 *   instance.dismiss();                                            // animated, returns a promise
 *
 * Where the settings come from, the first one which gives it wins:
 *   1. the options of show()
 *   2. the toaster: <popover-toaster position="bottom-left" timeout="8000" max-toasts="3">
 *      or toaster.defaults = { ... } (any option), or the props of <ToasterContextProvider>
 *   3. defaults exported by this module: defaults.timeout = 5000 (every toaster of the page)
 *   4. built in: position "top-right", timeout 5000, theme "light", intent "none", close button, pause on hover
 *
 * Colors: theme "light" (default), "dark", "auto" (as the system), "tinted", "accent", "brand", or your own
 * (.toast[data-theme="mine"] in your css), and single colors over it: colors: { background: "#fff" }.
 * Both are settings like the others: per toast, per toaster / provider, or for all with defaults.
 *
 * The functions exported by this module use the default toaster: <popover-toaster default> of the page, or
 * one they create. More toasters: put more elements to the page and call their methods:
 * document.querySelector("#mine").show({ ... }). Keep a toaster outside of hidden (display: none) parts of
 * the page: there its toasts are not rendered.
 *
 * How it uses the Popover API: the <popover-toaster> element has popover="manual":
 * - "manual": no light dismiss, Esc doesn't close it and it doesn't close other popovers
 * - top layer: toasts are above everything, <dialog> and other popovers included, no z-index
 * It is shown with the first toast and hidden with the last one. It covers the window but lets every click
 * through (pointer-events), only the toasts catch them. One stack of toasts per position.
 */
export type Intent = "none" | "primary" | "success" | "warning" | "danger";
export type Position = "top-left" | "top" | "top-right" | "bottom-left" | "bottom" | "bottom-right";
/** built in themes of toast.css. Your own: any name + .toast[data-theme="name"] { --toast-...: ... } */
export type Theme = "light" | "dark" | "auto" | "tinted" | "accent" | "brand" | (string & {});
export declare const themes: readonly ["light", "dark", "auto", "tinted", "accent", "brand"];
/** single colors, over the theme. Each one is a custom property of toast.css: --toast-<name> */
export type ToastColors = Partial<Record<"background" | "color" | "border" | "action" | "hover" | "primary" | "success" | "warning" | "danger" | "accent", string>>;
export declare const positions: Position[];
export type ToastAction = {
    text: string;
    onClick: (event: MouseEvent, toast: ToastInstance) => void;
    /** dismiss the toast after onClick. Default true */
    dismiss?: boolean;
};
export type ToastOptions = {
    /** text (inserted as text, safe for user input) or any DOM node (its buttons and listeners keep working) */
    message?: string | Node;
    /** HTML, inserted with innerHTML: never with text coming from the user */
    html?: string;
    /** look and icon. Default "none" */
    intent?: Intent;
    /** true: the icon of the intent (none for "none"), false: no icon, string: SVG / HTML markup, or a node */
    icon?: boolean | string | Node;
    /** buttons on the right of the message, like "Undo", "View" */
    action?: ToastAction | ToastAction[];
    /** look: "light" (default), "dark", "auto" (as the system), "tinted", "accent", "brand" or your own */
    theme?: Theme;
    /** single colors over the theme: { background: "#fff", action: "#e37400" } */
    colors?: ToastColors;
    /** milliseconds after which the toast dismisses itself. 0: never (only dismiss() / the close button). Default 5000 */
    timeout?: number;
    /** corner / edge of the window. Default "top-right" */
    position?: Position;
    /** the × button. Default true */
    closeButton?: boolean;
    /** the countdown waits while the mouse is over the toast. Default true */
    pauseOnHover?: boolean;
    /** called once, when the toast starts to go away. expired: true when it was the timeout */
    onDismiss?: (expired: boolean) => void;
    /** called once, when the element is removed (after the exit animation) */
    onRemove?: () => void;
    /** show() with the key of a toast which is on the screen updates it in place instead of adding another one */
    key?: string;
    /** extra class(es) of the toast element */
    className?: string;
};
export type ToastInstance = {
    key: string;
    /** the .toast element */
    element: HTMLElement;
    /** options the toast was shown / last updated with (after merging with the defaults) */
    options: ToastOptions;
    /** changes the toast in place (message, intent, action ...) and restarts its countdown */
    update: (options: ToastOptions) => ToastInstance;
    /** animated. Resolved when the toast is gone. Safe to call many times */
    dismiss: () => Promise<void>;
};
/** settings of a toaster: the defaults of the options of its toasts + how many toasts can be on the screen */
export type ToasterDefaults = Omit<ToastOptions, "message" | "html" | "key" | "onDismiss" | "onRemove" | "action"> & {
    /** the oldest toasts are dismissed when there are more. 0: no limit. Default 0 */
    maxToasts?: number;
};
/** for every toaster of the page, below the settings of the toaster itself */
export declare const defaults: Required<Omit<ToasterDefaults, "icon" | "className" | "colors">> & Pick<ToasterDefaults, "icon" | "className" | "colors">;
/**
 * <popover-toaster> - container of toasts. Attributes: position, timeout, intent, theme, max-toasts.
 * Property defaults: any option (they win over the attributes). Methods: show, dismiss, clear, getToasts.
 */
export declare class ToasterElement extends HTMLElement {
    #private;
    static observedAttributes: string[];
    /** defaults of this toaster: any option of show() + maxToasts. Undefined: the module defaults apply */
    defaults: ToasterDefaults;
    connectedCallback(): void;
    /** the settings in force: module defaults < attributes < defaults property */
    settings(): typeof defaults;
    show(options: ToastOptions): ToastInstance;
    /** dismisses the toast with this key (or this instance) */
    dismiss(key: string | ToastInstance): Promise<void>;
    /** dismisses all toasts of this toaster */
    clear(): Promise<void>;
    /** toasts on the screen, the oldest first */
    getToasts(): ToastInstance[];
}
declare global {
    interface HTMLElementTagNameMap {
        "popover-toaster": ToasterElement;
    }
}
/**
 * the default toaster, used by show(), dismiss(), clear(), getToasts() of this module: <popover-toaster default>
 * when the page has one (to set its attributes in the markup), otherwise one created and appended to <body>.
 * Other <popover-toaster> elements are never used by these functions: call their own methods.
 */
export declare function getToaster(): ToasterElement;
/** shows a toast in the default toaster */
export declare const show: (options: ToastOptions) => ToastInstance;
/** dismisses a toast of the default toaster, by its key or instance */
export declare const dismiss: (key: string | ToastInstance) => Promise<void>;
/** dismisses all toasts of the default toaster */
export declare const clear: () => Promise<void>;
/** toasts of the default toaster on the screen, the oldest first */
export declare const getToasts: () => ToastInstance[];
