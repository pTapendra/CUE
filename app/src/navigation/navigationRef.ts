import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './types';

/** The app's navigator, for what happens outside a screen: a tapped reminder opens its block. */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** Runs `go` once the navigator is ready (a tap can arrive while the app is still starting). */
export function whenNavigationReady(go: () => void, triesLeft = 40): void {
  if (navigationRef.isReady()) go();
  else if (triesLeft > 0) setTimeout(() => whenNavigationReady(go, triesLeft - 1), 50);
}
