import { useId, useSyncExternalStore } from "react";

// Aparência da interface. Só a preferência de tema é guardada no navegador;
// "system" (padrão) não grava nada e acompanha o sistema operacional.
export type ThemePreference = "system" | "light" | "dark";
type Theme = "light" | "dark";

const STORAGE_KEY = "sabor-e-arte.aparencia";
const CHROME_COLOR: Record<Theme, string> = { light: "#0b0a09", dark: "#000000" };
const listeners = new Set<() => void>();
const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)");

function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

let preference: ThemePreference = readPreference();

function resolve(value: ThemePreference): Theme {
  return value === "system" ? (systemDark().matches ? "dark" : "light") : value;
}

function apply() {
  const theme = resolve(preference);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", CHROME_COLOR[theme]);
  listeners.forEach((listener) => listener());
}

/** Aplica o tema antes da primeira renderização e passa a acompanhar o sistema. */
export function startTheme() {
  apply();
  systemDark().addEventListener("change", () => { if (preference === "system") apply(); });
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    preference = readPreference();
    apply();
  });
}

export function setThemePreference(next: ThemePreference) {
  preference = next;
  try {
    if (next === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch { /* Sem armazenamento, a escolha vale só nesta aba. */ }
  apply();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useTheme() {
  const snapshot = useSyncExternalStore(subscribe, () => `${preference}:${resolve(preference)}`);
  const [current, theme] = snapshot.split(":") as [ThemePreference, Theme];
  return { preference: current, theme };
}

function ThemeIcon({ theme }: { theme: Theme | "system" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {theme === "dark" ? <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        : theme === "light" ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
        : <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>}
    </svg>
  );
}

/** Alterna entre claro e escuro. O estado pressionado indica o tema escuro ativo. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme } = useTheme();
  const dark = theme === "dark";
  return (
    <button type="button" className={`theme-toggle ${className}`} aria-pressed={dark} aria-label="Tema escuro"
      title={dark ? "Mudar para o tema claro" : "Mudar para o tema escuro"}
      onClick={() => setThemePreference(dark ? "light" : "dark")}>
      <ThemeIcon theme={dark ? "dark" : "light"} />
    </button>
  );
}

/** Escolha explícita entre sistema, claro e escuro, com botões de opção nativos. */
export function ThemeChoice({ className = "" }: { className?: string }) {
  const { preference: current } = useTheme();
  const name = useId();
  const options: [ThemePreference, string][] = [["system", "Sistema"], ["light", "Claro"], ["dark", "Escuro"]];
  return (
    <fieldset className={`theme-choice ${className}`}>
      <legend>Aparência</legend>
      <div>
        {options.map(([value, label]) => (
          <label key={value} data-checked={current === value}>
            <input type="radio" name={name} value={value} checked={current === value}
              onChange={() => setThemePreference(value)} />
            <ThemeIcon theme={value} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
