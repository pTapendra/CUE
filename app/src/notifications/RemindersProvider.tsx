import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, StyleSheet, Text, View } from 'react-native';
import { useApi } from '../api/ApiContext';
import { friendlyMessage, type ApiChange } from '../api/client';
import type { ItemStatus, Reminder, ReminderSettings } from '../api/types';
import { navigationRef, whenNavigationReady } from '../navigation/navigationRef';
import { FollowUpSheet } from '../screens/sheets/FollowUpSheet';
import { Button, useToast } from '../ui/kit';
import { radius, space, type, useTokens } from '../ui/tokens';
import type { LocalNotifier, LocalReminder, NotificationPermission, ReminderTap } from './LocalNotifier';
import { reminderText } from './reminderText';

/** Set once Cue has explained reminders on this phone: it never asks on its own again. */
export const ASKED_KEY = 'cue.reminders.asked';
/** Accepting one block, or Accept all. */
const ACCEPTS = /^\/api\/blocks\/(accept|[^/]+\/accept)$/;

export const GONE_BLOCK = 'This study block is no longer in your plan.';
export const GONE_FOLLOW_UP = 'This question has already been answered.';

interface RemindersValue {
  inbox: Reminder[];
  settings: ReminderSettings | null;
  permission: NotificationPermission;
  /** The follow-up whose "How did it go?" sheet is open. */
  followUp: ReminderTap | null;
  /** Loads the reminders and gives the phone exactly the ones it should show. */
  sync: () => Promise<void>;
  /** Does what tapping the reminder's notification does. */
  open: (tap: ReminderTap) => void;
  closeFollowUp: () => void;
  dismiss: (id: string) => Promise<void>;
  /** Saves the switch and quiet hours; the server re-plans, and the phone re-syncs. Throws when refused. */
  saveSettings: (next: Pick<ReminderSettings, 'enabled' | 'quietStart' | 'quietEnd'>) => Promise<void>;
}

const RemindersContext = createContext<RemindersValue | null>(null);

export function useReminders(): RemindersValue {
  const value = useContext(RemindersContext);
  if (!value) throw new Error('useReminders needs a RemindersProvider');
  return value;
}

/** The tap a notification for `r` carries. */
export const tapOf = (r: Reminder): ReminderTap => ({
  reminderId: r.id,
  kind: r.kind,
  itemId: r.itemId,
  blockId: r.blockId,
  blockStartsAt: r.blockStartsAt,
});

const toLocal = (r: Reminder): LocalReminder => ({ id: r.id, at: new Date(r.notifyAt!), ...reminderText(r), tap: tapOf(r) });

/**
 * Keeps the phone's notifications in step with the reminders the server plans (R4). It re-syncs when the app
 * starts or comes back, after every saved change that can move a reminder, and when the phone changes account
 * (cancelling everything first, so no other account's reminder is ever shown). The first time a block is accepted
 * it explains reminders before the phone asks for permission.
 */
export function RemindersProvider({ notifier, children }: { notifier: LocalNotifier; children: React.ReactNode }) {
  const api = useApi();
  const toast = useToast();
  const [inbox, setInbox] = useState<Reminder[]>([]);
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>('undetermined');
  const [explaining, setExplaining] = useState(false);
  const [followUp, setFollowUp] = useState<ReminderTap | null>(null);
  const [answering, setAnswering] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  /** The inbox as last loaded, for a follow-up tapped before or during a sync. */
  const inboxRef = useRef<Reminder[]>([]);
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const mounted = useRef(true);

  const syncOnce = useCallback(async () => {
    try {
      const list = await api.reminders();
      const allowed = await notifier.permission();
      if (!mounted.current) return;
      inboxRef.current = list.inbox;
      setInbox(list.inbox);
      setSettings(list.settings);
      setPermission(allowed);
      if (allowed === 'granted' && list.settings.enabled) {
        await notifier.replaceAll(list.schedule.filter((r) => r.notifyAt !== null).map(toLocal));
      } else {
        await notifier.cancelAll();
      }
    } catch {
      // Offline or a server error: the phone keeps what it has; the next sync puts it right.
    }
  }, [api, notifier]);

  /** One sync at a time; a request meanwhile runs once more afterwards. */
  const sync = useCallback((): Promise<void> => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const run = async () => {
      do {
        again.current = false;
        await syncOnce();
      } while (again.current && mounted.current);
    };
    running.current = run().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [syncOnce]);

  const explainOnce = useCallback(async () => {
    if ((await api.store.getItem(ASKED_KEY)) !== null) return;
    if ((await notifier.permission()) !== 'undetermined') {
      await api.store.setItem(ASKED_KEY, '1');
      return;
    }
    if (mounted.current) setExplaining(true);
  }, [api, notifier]);

  async function answerExplainer(allow: boolean) {
    setExplaining(false);
    await api.store.setItem(ASKED_KEY, '1');
    if (!allow) return;
    setPermission(await notifier.requestPermission());
    await sync();
  }

  const open = useCallback(
    (tap: ReminderTap) => {
      if (tap.kind === 'follow_up') {
        setAnswerError(null);
        setFollowUp(tap);
        return;
      }
      if (tap.blockId === null) {
        toast.show(GONE_BLOCK);
        return;
      }
      const blockId = tap.blockId;
      whenNavigationReady(() =>
        navigationRef.navigate('Tabs', { screen: 'Schedule', params: { date: tap.blockStartsAt, view: 'day', blockId } }),
      );
    },
    [toast],
  );

  useEffect(() => {
    mounted.current = true;
    const stopChanges = api.onChange((change: ApiChange) => {
      if (change.kind === 'account') {
        inboxRef.current = [];
        setInbox([]);
        setFollowUp(null);
        notifier.cancelAll().catch(() => {});
      } else if (change.method === 'POST' && ACCEPTS.test(change.path)) {
        explainOnce();
      }
      sync();
    });
    const stopTaps = notifier.onTap(open);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    sync();
    notifier
      .takeLaunchTap()
      .then((tap) => {
        if (tap && mounted.current) open(tap);
      })
      .catch(() => {});
    return () => {
      mounted.current = false;
      stopChanges();
      stopTaps();
      appState.remove();
    };
  }, [api, notifier, sync, explainOnce, open]);

  const followUpReminder = followUp ? (inbox.find((r) => r.id === followUp.reminderId) ?? null) : null;

  // A follow-up tapped before its inbox entry has loaded (a tap that opened the app) waits for one sync; if it is
  // still not there, it was answered or dismissed already.
  useEffect(() => {
    if (!followUp || inboxRef.current.some((r) => r.id === followUp.reminderId)) return;
    let live = true;
    sync().then(() => {
      if (!live || !mounted.current || inboxRef.current.some((r) => r.id === followUp.reminderId)) return;
      setFollowUp(null);
      toast.show(GONE_FOLLOW_UP);
    });
    return () => {
      live = false;
    };
  }, [followUp, sync, toast]);

  async function answer(status: ItemStatus) {
    if (!followUpReminder) return;
    const id = followUpReminder.id;
    setAnswering(true);
    setAnswerError(null);
    try {
      await api.answerReminder(id, status);
      inboxRef.current = inboxRef.current.filter((r) => r.id !== id);
      setInbox((list) => list.filter((r) => r.id !== id));
      setFollowUp(null);
    } catch (err) {
      setAnswerError(friendlyMessage(err));
    } finally {
      setAnswering(false);
    }
  }

  const dismiss = useCallback(
    async (id: string) => {
      inboxRef.current = inboxRef.current.filter((r) => r.id !== id);
      setInbox((list) => list.filter((r) => r.id !== id));
      try {
        await api.dismissReminder(id);
      } catch {
        await sync();
      }
    },
    [api, sync],
  );

  const saveSettings = useCallback(
    async (next: Pick<ReminderSettings, 'enabled' | 'quietStart' | 'quietEnd'>) => {
      const saved = await api.saveReminderSettings(next);
      if (mounted.current) setSettings(saved.settings);
    },
    [api],
  );

  const value = useMemo<RemindersValue>(
    () => ({ inbox, settings, permission, followUp, sync, open, closeFollowUp: () => setFollowUp(null), dismiss, saveSettings }),
    [inbox, settings, permission, followUp, sync, open, dismiss, saveSettings],
  );

  return (
    <RemindersContext.Provider value={value}>
      {children}
      {followUpReminder ? (
        <FollowUpSheet
          reminder={followUpReminder}
          busy={answering}
          error={answerError}
          onAnswer={answer}
          onLater={() => setFollowUp(null)}
        />
      ) : null}
      {explaining ? <ReminderExplainer onAllow={() => answerExplainer(true)} onNotNow={() => answerExplainer(false)} /> : null}
    </RemindersContext.Provider>
  );
}

/** Shown once, the first time a block is accepted, before the phone's own permission prompt. */
function ReminderExplainer({ onAllow, onNotNow }: { onAllow: () => void; onNotNow: () => void }) {
  const { colors } = useTokens();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onNotNow}>
      <View style={styles.backdrop}>
        <View accessibilityRole="alert" style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}>
          <Text accessibilityRole="header" style={[type.title, { color: colors.text }]}>
            Reminders
          </Text>
          <Text style={[type.body, { color: colors.text2 }]}>
            Cue can remind you when a study block starts, and ask afterwards how it went. You can change this in Settings.
          </Text>
          <View style={styles.buttons}>
            <Button title="Not now" variant="plain" onPress={onNotNow} />
            <Button title="Allow" onPress={onAllow} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(0,0,0,0.35)' },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.md },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
