export type Appearance = "system" | "light" | "dark";

const storageKey = "foldlane:appearance";
const eventName = "foldlane-appearance";
export const systemAppearance = () => "system" as const;

// This runs in the static head, before route bundles and hydration.
export const appearanceBootstrap = `try {
  const preference = localStorage.getItem(${JSON.stringify(storageKey)});
  if (preference === "light" || preference === "dark") document.documentElement.dataset.foldlaneTheme = preference;
} catch {}`;

function sanitize(value: string | null | undefined): Appearance {
  return value === "light" || value === "dark" ? value : "system";
}

export function readAppearance(): Appearance {
  return sanitize(document.documentElement.dataset.foldlaneTheme);
}

export function chooseAppearance(value: Appearance) {
  document.documentElement.dataset.foldlaneTheme = value;
  try { localStorage.setItem(storageKey,value); } catch { /* The current document still follows the choice. */ }
  window.dispatchEvent(new Event(eventName));
}

export function subscribeAppearance(listener: () => void) {
  function storageChanged(event: StorageEvent) {
    if (event.key !== null && event.key !== storageKey) return;
    document.documentElement.dataset.foldlaneTheme = sanitize(event.newValue);
    listener();
  }
  window.addEventListener("storage",storageChanged);
  window.addEventListener(eventName,listener);
  return ()=>{
    window.removeEventListener("storage",storageChanged);
    window.removeEventListener(eventName,listener);
  };
}
