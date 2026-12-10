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
export const themes = [
    "light",
    "dark",
    "auto",
    "tinted",
    "accent",
    "brand",
];
export const positions = [
    "top-left",
    "top",
    "top-right",
    "bottom-left",
    "bottom",
    "bottom-right",
];
/** for every toaster of the page, below the settings of the toaster itself */
export const defaults = {
    theme: "light",
    intent: "none",
    icon: true,
    timeout: 5000,
    position: "top-right",
    closeButton: true,
    pauseOnHover: true,
    maxToasts: 0,
};
// Material icons (Apache License 2.0), the ones the Google Cloud console uses
const svg = (path) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor"><path d="${path}"/></svg>`;
const icons = {
    none: "",
    primary: svg("M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"),
    success: svg("M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"),
    warning: svg("M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"),
    danger: svg("M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"),
};
const closeIcon = svg("M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z");
let counter = 0;
/** attributes of <popover-toaster> -> its defaults */
const attributes = {
    position: (value) => positions.includes(value)
        ? { position: value }
        : {},
    timeout: (value) => Number.isFinite(Number(value)) ? { timeout: Number(value) } : {},
    intent: (value) => ({ intent: value }),
    theme: (value) => ({ theme: value }),
    "max-toasts": (value) => Number.isFinite(Number(value)) ? { maxToasts: Number(value) } : {},
};
/**
 * <popover-toaster> - container of toasts. Attributes: position, timeout, intent, theme, max-toasts.
 * Property defaults: any option (they win over the attributes). Methods: show, dismiss, clear, getToasts.
 */
export class ToasterElement extends HTMLElement {
    static observedAttributes = Object.keys(attributes);
    /** defaults of this toaster: any option of show() + maxToasts. Undefined: the module defaults apply */
    defaults = {};
    #toasts = new Map();
    connectedCallback() {
        this.popover = "manual";
        this.setAttribute("role", "region");
        this.setAttribute("aria-label", this.getAttribute("aria-label") || "Notifications");
    }
    /** the settings in force: module defaults < attributes < defaults property */
    settings() {
        const fromAttributes = Object.entries(attributes).reduce((all, [name, parse]) => this.hasAttribute(name)
            ? { ...all, ...parse(this.getAttribute(name)) }
            : all, {});
        const own = Object.fromEntries(Object.entries(this.defaults).filter(([, value]) => value !== undefined));
        return { ...defaults, ...fromAttributes, ...own };
    }
    #stack(position) {
        let stack = this.querySelector(`:scope > .toast-stack[data-position="${position}"]`);
        if (!stack) {
            stack = document.createElement("div");
            stack.className = "toast-stack";
            stack.dataset.position = position;
            this.append(stack);
        }
        return stack;
    }
    show(options) {
        const existing = options.key ? this.#toasts.get(options.key) : undefined;
        if (existing) {
            return existing.update(options);
        }
        const key = options.key || `toast-${++counter}`;
        const element = document.createElement("div");
        element.className = "toast";
        element.dataset.key = key;
        let timer;
        let dismissing;
        let current = {};
        const close = (expired) => {
            dismissing ??= (async () => {
                clearTimeout(timer);
                this.#toasts.delete(key);
                current.onDismiss?.(expired);
                element.classList.add("toast-closing");
                // wait for the transition defined in toast.css (none: resolves immediately)
                await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
                element.remove();
                current.onRemove?.();
                if (this.#toasts.size === 0 && this.matches(":popover-open")) {
                    this.hidePopover();
                }
            })();
            return dismissing;
        };
        const start = () => {
            clearTimeout(timer);
            if (current.timeout > 0) {
                timer = setTimeout(() => close(true), current.timeout);
            }
        };
        const instance = {
            key,
            element,
            get options() {
                return current;
            },
            dismiss: () => close(false),
            update: (changes) => {
                if (dismissing)
                    return instance;
                // a new message replaces the old one, whichever kind it was
                const content = "message" in changes || "html" in changes
                    ? { message: undefined, html: undefined }
                    : {};
                current = {
                    ...this.settings(),
                    ...current,
                    ...content,
                    ...changes,
                    key,
                };
                this.#render(element, instance);
                // another position: move to its stack
                const stack = this.#stack(current.position);
                if (element.parentElement !== stack)
                    stack.append(element);
                start();
                return instance;
            },
        };
        element.addEventListener("mouseenter", () => {
            if (current.pauseOnHover)
                clearTimeout(timer);
        });
        element.addEventListener("mouseleave", () => {
            if (current.pauseOnHover && !dismissing)
                start();
        });
        this.#toasts.set(key, instance);
        if (!this.isConnected)
            document.body.append(this);
        if (!this.matches(":popover-open"))
            this.showPopover();
        instance.update(options);
        // too many: the oldest go
        const { maxToasts } = this.settings();
        if (maxToasts > 0) {
            [...this.#toasts.values()]
                .slice(0, -maxToasts)
                .forEach((toast) => toast.dismiss());
        }
        return instance;
    }
    #render(element, instance) {
        const options = instance.options;
        const intent = options.intent || "none";
        element.className = `toast toast-${intent}${options.className ? ` ${options.className}` : ""}`;
        element.dataset.theme = options.theme || "light";
        element.removeAttribute("style");
        for (const [name, color] of Object.entries(options.colors || {})) {
            if (color)
                element.style.setProperty(`--toast-${name}`, color);
        }
        element.setAttribute("role", intent === "danger" || intent === "warning" ? "alert" : "status");
        element.replaceChildren();
        const icon = options.icon === true ? icons[intent] : options.icon;
        if (icon) {
            const wrapper = document.createElement("span");
            wrapper.className = "toast-icon";
            if (typeof icon === "string")
                wrapper.innerHTML = icon;
            else
                wrapper.append(icon);
            element.append(wrapper);
        }
        const body = document.createElement("div");
        body.className = "toast-message";
        if (options.html !== undefined)
            body.innerHTML = options.html;
        else if (typeof options.message === "string")
            body.textContent = options.message;
        else if (options.message)
            body.append(options.message);
        element.append(body);
        const actions = [].concat(options.action || []);
        for (const action of actions) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "toast-action";
            button.textContent = action.text;
            button.addEventListener("click", (event) => {
                action.onClick(event, instance);
                if (action.dismiss !== false)
                    instance.dismiss();
            });
            element.append(button);
        }
        if (options.closeButton) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "toast-close";
            button.setAttribute("aria-label", "Dismiss");
            button.innerHTML = closeIcon;
            button.addEventListener("click", () => instance.dismiss());
            element.append(button);
        }
    }
    /** dismisses the toast with this key (or this instance) */
    dismiss(key) {
        const toast = typeof key === "string" ? this.#toasts.get(key) : key;
        return toast ? toast.dismiss() : Promise.resolve();
    }
    /** dismisses all toasts of this toaster */
    clear() {
        return Promise.all([...this.#toasts.values()].map((toast) => toast.dismiss())).then(() => undefined);
    }
    /** toasts on the screen, the oldest first */
    getToasts() {
        return [...this.#toasts.values()];
    }
}
if (!customElements.get("popover-toaster")) {
    customElements.define("popover-toaster", ToasterElement);
}
/**
 * the default toaster, used by show(), dismiss(), clear(), getToasts() of this module: <popover-toaster default>
 * when the page has one (to set its attributes in the markup), otherwise one created and appended to <body>.
 * Other <popover-toaster> elements are never used by these functions: call their own methods.
 */
export function getToaster() {
    let toaster = document.querySelector("popover-toaster[default]");
    if (!toaster) {
        toaster = document.createElement("popover-toaster");
        toaster.setAttribute("default", "");
        document.body.append(toaster);
    }
    return toaster;
}
/** shows a toast in the default toaster */
export const show = (options) => getToaster().show(options);
/** dismisses a toast of the default toaster, by its key or instance */
export const dismiss = (key) => getToaster().dismiss(key);
/** dismisses all toasts of the default toaster */
export const clear = () => getToaster().clear();
/** toasts of the default toaster on the screen, the oldest first */
export const getToasts = () => getToaster().getToasts();
