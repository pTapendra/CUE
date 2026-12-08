import { createContext, useContext } from 'react';

/** The Cue server the app uses, and a way to change it (Settings → Cue server). */
export interface ServerAddress {
  url: string;
  automaticUrl: string;
  /** Whether the student typed the address on this phone (it wins over the automatic one). */
  overridden: boolean;
  /** Saves `url` on the phone, or goes back to the automatic address with null, then starts the app again on it. */
  change: (url: string | null) => Promise<void>;
}

export const ServerAddressContext = createContext<ServerAddress | null>(null);

export function useServerAddress(): ServerAddress {
  const value = useContext(ServerAddressContext);
  if (!value) throw new Error('useServerAddress needs the app root');
  return value;
}
