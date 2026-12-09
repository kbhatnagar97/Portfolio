import type { IBoardRow, TCreateBoardClient } from '../contracts';
import { googleId, loadGoogleId, type IGoogleCredential, type IGoogleId } from './google';
import { createBoardApi, parseBoard, parseConfig, parseName, parseSubmit } from './http';

// Google's dark pill reads on the night page; Google's rules forbid restyling the button itself.
const BUTTON: Readonly<Record<string, string>> = {
  type: 'standard',
  theme: 'filled_black',
  size: 'large',
  text: 'signin_with',
  shape: 'pill',
  logo_alignment: 'left',
};

const NO_ROWS: { readonly rows: readonly IBoardRow[]; readonly me: IBoardRow | null } = Object.freeze({ rows: Object.freeze([]), me: null });

/**
 * The global board. Asks /api/race/config once at creation and stays off (enabled false) on any failure; loads Google's
 * script only when enabled and a sign in slot is mounted. Every method resolves; none throws.
 */
export const createBoardClient: TCreateBoardClient = () => {
  const api = createBoardApi();
  const listeners = new Set<() => void>();
  let enabled = false;
  let clientId = '';
  let account: { readonly name: string } | null = null;
  let slot: HTMLElement | null = null;
  let initialised: IGoogleId | null = null;
  let disposed = false;

  const notify = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // a listener's failure stays its own; the others still hear the change
      }
    }
  };

  const onCredential = ({ credential }: IGoogleCredential) => {
    if (disposed || typeof credential !== 'string') return;
    void api.post('/api/race/session', { credential }, parseName).then((reply) => {
      if (!disposed && reply?.name) setAccount(reply.name);
    });
  };

  const renderButton = (google: IGoogleId, target: HTMLElement) => {
    if (disposed || slot !== target || account) return;
    try {
      // FedCM keeps the button working where browsers block third party cookies; others fall back to the popup.
      if (initialised !== google)
        google.initialize({ client_id: clientId, callback: onCredential, ux_mode: 'popup', context: 'signin', auto_select: false, use_fedcm_for_button: true });
      initialised = google;
      target.replaceChildren();
      google.renderButton(target, BUTTON);
    } catch {
      // the library refused (an unknown origin for this client id): the slot stays empty
    }
  };

  const renderSlot = () => {
    const target = slot;
    if (!target || !enabled) return;
    if (account) {
      target.replaceChildren();
      return;
    }
    void loadGoogleId().then((google) => {
      if (google) renderButton(google, target);
    });
  };

  const setAccount = (name: string | null) => {
    if ((account?.name ?? null) === name) return;
    account = name === null ? null : { name };
    renderSlot();
    notify();
  };

  const settled: Promise<boolean> = (async () => {
    const config = await api.get('/api/race/config', parseConfig);
    if (disposed || !config) return false;
    clientId = config.clientId;
    enabled = true;
    const me = await api.get('/api/race/me', parseName);
    if (!disposed && me?.name) account = { name: me.name };
    return !disposed;
  })().catch(() => false);

  return {
    get enabled() {
      return enabled;
    },
    ready: () => settled,
    account: () => account,
    mountSignIn: (container) => {
      if (container === slot) return;
      slot?.replaceChildren();
      slot = container;
      if (container) void settled.then(() => slot === container && renderSlot());
    },
    signOut: () => {
      if (!enabled || !account) return;
      void api.remove('/api/race/session');
      googleId()?.disableAutoSelect();
      setAccount(null);
    },
    rename: async (name) => {
      if (!enabled || !account) return false;
      const reply = await api.post('/api/race/rename', { name }, parseName);
      if (disposed || !reply?.name) return false;
      setAccount(reply.name);
      return true;
    },
    submit: async (result) => {
      const { autodrive, ...race } = result;
      if (!enabled || !account || autodrive) return null;
      return api.post('/api/race/result', race, parseSubmit);
    },
    top: async (scope) => (enabled ? ((await api.get(`/api/race/board?scope=${scope}`, parseBoard)) ?? NO_ROWS) : NO_ROWS),
    onChange: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      disposed = true;
      enabled = false;
      api.abortAll();
      listeners.clear();
      slot?.replaceChildren();
      slot = null;
    },
  };
};
