import React from 'react';
import { Linking } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';
import { ApiClient } from '../src/api/client';
import type { Item, Reminder, StudyBlock } from '../src/api/types';
import type { NotificationPermission, ReminderTap } from '../src/notifications/LocalNotifier';
import { ASKED_KEY, GONE_FOLLOW_UP, tapOf } from '../src/notifications/RemindersProvider';
import { PHONE_NOTIFICATIONS_OFF, SAME_QUIET_HOURS } from '../src/screens/settings/RemindersSection';
import { fakeNotifier } from '../test-support/fakeNotifier';
import { fakeServer, memoryStore } from '../test-support/fakeServer';
import { comeBackToApp, flush, press, tap, texts } from '../test-support/ui';

jest.useFakeTimers({ now: new Date(2026, 10, 2, 9, 0), doNotFake: ['nextTick', 'setImmediate'] });

type Node = ReactTestRenderer.ReactTestInstance;

const essay: Item = {
  id: 'item-essay',
  title: 'Essay draft',
  courseId: null,
  courseName: 'Writing',
  source: 'manual',
  kind: 'assignment',
  dueAt: new Date(2026, 10, 6, 17, 0).toISOString(),
  endsAt: null,
  allDay: false,
  studyMinutes: 120,
  status: 'not_started',
};

const block = (id: string, day: number, hour: number, state: StudyBlock['state'] = 'proposed', index = 1): StudyBlock => ({
  id,
  itemId: essay.id,
  itemTitle: essay.title,
  itemKind: 'assignment',
  courseName: 'Writing',
  itemDueAt: essay.dueAt,
  itemStudyMinutes: 120,
  startsAt: new Date(2026, 10, day, hour, 0).toISOString(),
  endsAt: new Date(2026, 10, day, hour + 1, 0).toISOString(),
  state,
  index,
  total: 2,
  clash: null,
});

/** A follow-up in the inbox for the block that ran yesterday evening. */
const followUp = (fields: Partial<Reminder> = {}): Reminder => ({
  id: 'r-follow',
  kind: 'follow_up',
  dueAt: new Date(2026, 10, 1, 19, 0).toISOString(),
  notifyAt: new Date(2026, 10, 1, 19, 0).toISOString(),
  held: null,
  itemId: essay.id,
  itemTitle: essay.title,
  courseName: 'Writing',
  itemStatus: 'not_started',
  blockId: 'block-old',
  blockStartsAt: new Date(2026, 10, 1, 18, 0).toISOString(),
  blockEndsAt: new Date(2026, 10, 1, 19, 0).toISOString(),
  blockIndex: 1,
  blockTotal: 2,
  ...fields,
});

let tree: ReactTestRenderer.ReactTestRenderer | undefined;

async function open(
  opts: {
    permission?: NotificationPermission;
    setup?: (s: ReturnType<typeof fakeServer>) => void;
    store?: ReturnType<typeof memoryStore>;
    launchTap?: ReminderTap;
  } = {},
) {
  const server = fakeServer();
  server.state.connected = true;
  server.state.items = [{ ...essay }];
  server.state.blocks = [block('block-1', 3, 18), block('block-2', 4, 18, 'proposed', 2)];
  opts.setup?.(server);
  const phone = fakeNotifier(opts.permission ?? 'granted');
  phone.state.launchTap = opts.launchTap ?? null;
  const store = opts.store ?? memoryStore();
  const client = new ApiClient('http://cue.test', store, server.fetchImpl);
  await act(async () => {
    tree = ReactTestRenderer.create(<App client={client} notifier={phone.notifier} />);
  });
  await flush();
  return { server, phone, client, store, root: tree!.root as Node };
}

afterEach(async () => {
  await act(async () => {
    tree?.unmount();
  });
  tree = undefined;
});

const scheduledIds = (phone: ReturnType<typeof fakeNotifier>) => phone.state.scheduled.map((r) => r.id);

async function acceptAll(root: Node) {
  await press(root, 'Schedule');
  await flush();
  await press(root, 'Accept all');
  await flush();
}

describe('the phone holds exactly the reminders the server plans', () => {
  it('schedules a start reminder and a follow-up for each accepted block, with the lock-screen text', async () => {
    const { phone, root } = await open();
    expect(phone.state.scheduled).toEqual([]);
    await acceptAll(root);

    expect(scheduledIds(phone)).toEqual(['block-1:start', 'block-1:follow_up', 'block-2:start', 'block-2:follow_up']);
    const [start, follow, later] = phone.state.scheduled;
    expect(start!.at).toEqual(new Date(2026, 10, 3, 18, 0));
    expect([start!.title, start!.body]).toEqual(['Time to start: Essay draft', 'Study block 1 of 2, 18:00–19:00']);
    expect([later!.title, later!.body]).toEqual(['Study block: Essay draft', 'Block 2 of 2, 18:00–19:00']);
    expect([follow!.title, follow!.body]).toEqual(['How did it go?', 'Essay draft: tap to set where it stands']);
    // No course name on the lock screen.
    expect(phone.state.scheduled.some((r) => `${r.title} ${r.body}`.includes('Writing'))).toBe(false);
    expect(start!.tap).toEqual({ reminderId: 'block-1:start', kind: 'start', itemId: essay.id, blockId: 'block-1', blockStartsAt: start!.tap.blockStartsAt });
  });

  it('re-syncs after a block is moved, rejected, a status changes, or a sync is confirmed', async () => {
    const { server, phone, client } = await open({ setup: (s) => (s.state.blocks = [block('block-1', 3, 18, 'accepted'), block('block-2', 4, 18, 'accepted', 2)]) });
    expect(scheduledIds(phone)).toHaveLength(4);

    await act(async () => {
      await client.moveBlock('block-1', new Date(2026, 10, 3, 20, 0).toISOString());
    });
    await flush();
    expect(phone.state.scheduled[0]!.at).toEqual(new Date(2026, 10, 3, 20, 0));

    await act(async () => {
      await client.rejectBlock('block-2');
    });
    await flush();
    expect(scheduledIds(phone)).toEqual(['block-1:start', 'block-1:follow_up']);

    const gets = () => server.state.calls.filter((c) => c.path === '/api/reminders').length;
    for (const change of [
      () => client.setStatus(essay.id, 'in_progress'),
      () => client.confirmSync(server.state.preview.syncId, [], {}),
      () => client.updateItem(essay.id, { studyMinutes: 180 }),
    ]) {
      const before = gets();
      await act(async () => {
        await change();
      });
      await flush();
      expect(gets()).toBeGreaterThan(before);
    }
  });

  it('re-syncs when the student comes back to the app', async () => {
    const { server, phone } = await open();
    server.state.blocks[0]!.state = 'accepted';
    await comeBackToApp();
    expect(scheduledIds(phone)).toEqual(['block-1:start', 'block-1:follow_up']);
  });

  it('schedules nothing when reminders are off, or the phone refuses notifications', async () => {
    const off = await open({ setup: (s) => (s.state.reminders.settings.enabled = false) });
    await acceptAll(off.root);
    expect(off.phone.state.scheduled).toEqual([]);
    await act(async () => tree?.unmount());

    const refused = await open({ permission: 'denied' });
    await acceptAll(refused.root);
    expect(refused.phone.state.scheduled).toEqual([]);
    expect(refused.phone.state.requests).toBe(0);
  });

  it("logging out cancels every reminder before the next account's are loaded", async () => {
    const { server, phone, client } = await open({ setup: (s) => (s.state.blocks = [block('block-1', 3, 18, 'accepted')]) });
    server.state.linked = true;
    expect(scheduledIds(phone)).toHaveLength(2);
    server.state.blocks = []; // the next account has none
    await act(async () => {
      await client.logout();
    });
    await flush();
    expect(phone.state.cancels).toBeGreaterThan(0);
    expect(phone.state.scheduled).toEqual([]);
  });
});

describe('asking for permission', () => {
  it('explains once, on the first accept; Allow asks the phone, then schedules', async () => {
    const { phone, root, client } = await open({ permission: 'undetermined' });
    await acceptAll(root);
    expect(texts(root)).toContain('Cue can remind you when a study block starts, and ask afterwards how it went. You can change this in Settings.');
    expect(phone.state.requests).toBe(0);

    await press(root, 'Allow');
    await flush();
    expect(phone.state.requests).toBe(1);
    expect(scheduledIds(phone)).toHaveLength(4);

    // Never again on its own.
    await act(async () => {
      await client.rejectBlock('block-2');
      await client.acceptBlock('block-1');
    });
    await flush();
    expect(texts(root)).not.toContain('Allow');
  });

  it('Not now asks nothing, and never asks again; reminders still reach the inbox', async () => {
    const store = memoryStore();
    const { phone, root, client } = await open({
      permission: 'undetermined',
      store,
      setup: (s) => (s.state.reminders.inbox = [followUp()]),
    });
    await act(async () => {
      await client.acceptBlock('block-1');
    });
    await flush();
    await press(root, 'Not now');
    await flush();
    expect(phone.state.requests).toBe(0);
    expect(phone.state.scheduled).toEqual([]);
    expect(await store.getItem(ASKED_KEY)).toBe('1');

    await act(async () => {
      await client.acceptBlock('block-2');
    });
    await flush();
    expect(texts(root)).not.toContain('Not now');

    await tap(root, 'Reminders, 1 waiting');
    await flush();
    expect(texts(root)).toContain('How did it go? Essay draft');
  });

  it("doesn't explain when the phone already decided", async () => {
    const { root, client } = await open({ permission: 'denied' });
    await act(async () => {
      await client.acceptBlock('block-1');
    });
    await flush();
    expect(texts(root)).not.toContain('Allow');
  });
});

describe('the inbox', () => {
  const start = (fields: Partial<Reminder> = {}): Reminder =>
    followUp({
      id: 'r-start',
      kind: 'start',
      dueAt: new Date(2026, 10, 2, 8, 30).toISOString(),
      blockId: 'block-1',
      blockStartsAt: new Date(2026, 10, 2, 8, 30).toISOString(),
      blockEndsAt: new Date(2026, 10, 2, 9, 30).toISOString(),
      ...fields,
    });

  it("shows Today's count, then the reminders with why any was held back", async () => {
    const { root } = await open({ setup: (s) => (s.state.reminders.inbox = [start({ held: 'quiet', notifyAt: null }), followUp({ held: 'limit', notifyAt: null })]) });
    await tap(root, 'Reminders, 2 waiting');
    await flush();
    const shown = texts(root);
    expect(shown).toEqual(expect.arrayContaining(['Reminders', 'Time to start: Essay draft', 'Today 08:30', 'Held back: quiet hours', 'How did it go? Essay draft', 'Held back: 4 a day']));
  });

  it('Dismiss takes one out', async () => {
    const { server, root } = await open({ setup: (s) => (s.state.reminders.inbox = [followUp()]) });
    await tap(root, 'Reminders, 1 waiting');
    await flush();
    await press(root, 'Dismiss');
    await flush();
    expect(server.state.reminders.dismissed).toEqual(['r-follow']);
    expect(texts(root)).toContain('No reminders.');
  });

  it('says "No reminders." when there are none, and Today shows no count', async () => {
    const { root } = await open();
    await tap(root, 'Reminders');
    await flush();
    expect(texts(root)).toContain('No reminders.');
  });

  it('a start reminder opens its block on Schedule', async () => {
    const { root } = await open({
      setup: (s) => {
        s.state.blocks = [{ ...block('block-1', 2, 8, 'accepted'), startsAt: new Date(2026, 10, 2, 8, 30).toISOString(), endsAt: new Date(2026, 10, 2, 9, 30).toISOString() }];
        s.state.reminders.inbox = [start()];
      },
    });
    await tap(root, 'Reminders, 1 waiting');
    await flush();
    await press(root, 'Time to start: Essay draft');
    await flush();
    expect(texts(root)).toContain('Study: Essay draft');
  });

  it("says so when a tapped reminder's block is gone", async () => {
    const { phone, root } = await open();
    await act(async () => {
      phone.tap({ reminderId: 'r', kind: 'start', itemId: essay.id, blockId: 'block-gone', blockStartsAt: new Date(2026, 10, 3, 18, 0).toISOString() });
    });
    await flush();
    expect(texts(root)).toContain('This study block is no longer in your plan.');
  });
});

describe('the follow-up: "How did it go?"', () => {
  /** A follow-up in the inbox, for the essay as it stands now. */
  const withFollowUp =
    (status: Item['status'] = 'not_started') =>
    (s: ReturnType<typeof fakeServer>) => {
      s.state.items[0]!.status = status;
      s.state.reminders.inbox = [followUp()];
    };

  async function openFromInbox(root: Node) {
    await tap(root, 'Reminders, 1 waiting');
    await flush();
    await press(root, 'How did it go? Essay draft');
    await flush();
  }

  it('shows the item, its course, the block and where it stands now', async () => {
    const { root } = await open({ setup: withFollowUp('in_progress') });
    await openFromInbox(root);
    expect(texts(root)).toEqual(
      expect.arrayContaining(['How did it go?', 'Essay draft', 'Writing', 'Now: In progress', 'Not started', 'In progress', 'Done', 'Postponed', 'Later']),
    );
  });

  it('Done sets the status, closes the sheet, and takes the follow-up out of the inbox', async () => {
    const { server, root } = await open({ setup: withFollowUp() });
    await openFromInbox(root);
    await press(root, 'Done');
    await flush();
    expect(server.state.reminders.answered).toEqual({ 'r-follow': 'done' });
    expect(server.state.items[0]!.status).toBe('done');
    expect(texts(root)).not.toContain('Later');
    expect(texts(root)).toContain('No reminders.');
  });

  it('Later closes it and leaves it in the inbox', async () => {
    const { server, root } = await open({ setup: withFollowUp() });
    await openFromInbox(root);
    await press(root, 'Later');
    await flush();
    expect(server.state.reminders.answered).toEqual({});
    expect(texts(root)).not.toContain('Later');
    expect(texts(root)).toContain('How did it go? Essay draft');
  });

  it('a notification tap opens it while the app runs, and a tap that opened the app opens it at launch', async () => {
    const running = await open({ setup: withFollowUp() });
    await act(async () => {
      running.phone.tap(tapOf(followUp()));
    });
    await flush();
    expect(texts(running.root)).toContain('Now: Not started');
    await act(async () => tree?.unmount());

    const launched = await open({ setup: withFollowUp('postponed'), launchTap: tapOf(followUp()) });
    expect(texts(launched.root)).toContain('Now: Postponed');
    await press(launched.root, 'In progress');
    await flush();
    expect(launched.server.state.reminders.answered).toEqual({ 'r-follow': 'in_progress' });
  });

  it('says so when the tapped follow-up was already answered', async () => {
    const { phone, root } = await open();
    await act(async () => {
      phone.tap(tapOf(followUp()));
    });
    await flush();
    expect(texts(root)).toContain(GONE_FOLLOW_UP);
    expect(texts(root)).not.toContain('Later');
  });
});

describe('Settings → Reminders', () => {
  async function openSettings(opts: Parameters<typeof open>[0] = {}) {
    const opened = await open({
      ...opts,
      setup: (s) => {
        s.state.blocks = [block('block-1', 3, 18, 'accepted')];
        opts.setup?.(s);
      },
    });
    await tap(opened.root, 'Settings');
    await flush();
    return opened;
  }

  /** Picks `hour`:`minute` in the time field labelled `label`, as the phone's picker would. */
  async function pickTime(root: Node, label: string, hour: number, minute = 0) {
    await tap(root, label);
    // The newest picker: on iOS an earlier one stays open until its Done.
    const pickers = root.findAllByType('DateTimePicker' as never);
    await act(async () => pickers[pickers.length - 1]!.props.onChange({ type: 'set' }, new Date(2026, 10, 2, hour, minute)));
    await flush();
  }

  const switchOf = (root: Node) => root.find((n) => n.props.accessibilityLabel === 'Reminders' && n.props.onValueChange !== undefined);

  it('shows the switch, quiet hours 22:00 to 08:00, and the daily limit', async () => {
    const { root } = await openSettings();
    expect(switchOf(root).props.value).toBe(true);
    expect(texts(root)).toEqual(expect.arrayContaining(['Quiet hours', '22:00', '08:00', "At most 4 reminders a day. Those that don't fit wait in the inbox."]));
    expect(texts(root)).not.toContain(PHONE_NOTIFICATIONS_OFF);
  });

  it('the switch turns reminders off: saved, and the phone drops every reminder', async () => {
    const { server, phone, root } = await openSettings();
    expect(phone.state.scheduled).toHaveLength(2);
    await act(async () => switchOf(root).props.onValueChange(false));
    await flush();
    expect(server.state.reminders.settings.enabled).toBe(false);
    expect(phone.state.scheduled).toEqual([]);
    expect(texts(root)).not.toContain('Quiet hours');

    await act(async () => switchOf(root).props.onValueChange(true));
    await flush();
    expect(phone.state.scheduled).toHaveLength(2);
  });

  it('changes quiet hours, saves them, and re-syncs the phone', async () => {
    const { server, root } = await openSettings();
    const gets = () => server.state.calls.filter((c) => c.path === '/api/reminders').length;
    const before = gets();
    await pickTime(root, 'Quiet hours start', 23, 30);
    expect(server.state.reminders.settings.quietStart).toBe('23:30');
    expect(texts(root)).toContain('23:30');
    await pickTime(root, 'Quiet hours end', 7);
    expect(server.state.reminders.settings.quietEnd).toBe('07:00');
    expect(gets()).toBeGreaterThan(before);
  });

  it('refuses quiet hours that start and end at the same time', async () => {
    const { server, root } = await openSettings();
    await pickTime(root, 'Quiet hours end', 22);
    expect(texts(root)).toContain(SAME_QUIET_HOURS);
    expect(server.state.reminders.settings.quietEnd).toBe('08:00');
    expect(server.state.calls.some((c) => c.method === 'PUT' && c.path === '/api/reminders/settings')).toBe(false);
  });

  it('says when the phone refuses notifications, and opens the phone settings', async () => {
    const openPhoneSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const { root } = await openSettings({ permission: 'denied' });
    expect(texts(root)).toContain(PHONE_NOTIFICATIONS_OFF);
    await press(root, 'Open phone settings');
    expect(openPhoneSettings).toHaveBeenCalled();
    openPhoneSettings.mockRestore();
  });

  it('What Cue keeps says what it keeps for reminders', async () => {
    const { root } = await openSettings();
    await press(root, 'What Cue keeps');
    await flush();
    expect(texts(root)).toContain('Cue keeps your quiet hours and which reminders you answered or dismissed.');
  });
});
