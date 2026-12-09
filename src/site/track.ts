type TGtag = (command: 'event', name: string, params?: Record<string, string>) => void;

// gtag exists only where the analytics tag loaded, so this does nothing on localhost, previews and builds without an ID
export const track = (name: string, params?: Record<string, string>) => (window as { gtag?: TGtag }).gtag?.('event', name, params);
