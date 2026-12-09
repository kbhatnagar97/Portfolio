// Google Identity Services: the only script the board adds to the page, loaded on the first sign in slot.
const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface IGoogleCredential {
  readonly credential?: string;
}

/** The part of google.accounts.id the board uses. */
export interface IGoogleId {
  initialize(config: {
    client_id: string;
    callback: (response: IGoogleCredential) => void;
    ux_mode: 'popup';
    context: 'signin';
    auto_select: false;
    use_fedcm_for_button: true;
  }): void;
  renderButton(parent: HTMLElement, options: Readonly<Record<string, string>>): void;
  disableAutoSelect(): void;
}

/** The loaded library, or null before the script ran. */
export const googleId = (): IGoogleId | null =>
  (window as unknown as { google?: { accounts?: { id?: IGoogleId } } }).google?.accounts?.id ?? null;

let loading: Promise<IGoogleId | null> | null = null;

/** Loads the script once; resolves null when it cannot load (blocked, offline), and a later call tries again. */
export const loadGoogleId = (): Promise<IGoogleId | null> => {
  loading ??= new Promise((resolve) => {
    const ready = googleId();
    if (ready) return resolve(ready);
    const script = document.createElement('script');
    const settle = () => {
      const id = googleId();
      if (!id) {
        script.remove();
        loading = null;
      }
      resolve(id);
    };
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = settle;
    script.onerror = settle;
    document.head.append(script);
  });
  return loading;
};
