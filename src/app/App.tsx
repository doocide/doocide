import { useCallback, useEffect, useRef, useState } from 'react';
import { loadTemplateText } from '@packs';
import { appBase, decodeIncoming, readFragment } from '../format/codec';
import { adopt, emptyDecision, joinInvite } from '../format/create';
import { checkBallot, checkInvite, createLock, openLock, openSealed, openWithPassphrase } from '../format/crypto';
import type { AnyEnvelope, Decision, Envelope, Invite, InviteEnvelope, PassphraseEnvelope, ReceivedBallot } from '../format/types';
import { FormatError, parseAnyEnvelopeText, parseEnvelopeText, parseIncomingText, type FormatErrorCode, type Incoming } from '../format/validate';
import { getLang, t, useLang } from '../i18n';
import { BallotReview } from './BallotReview';
import { DecisionView, type IncomingSource } from './DecisionView';
import { addBallots, applyFolderResults, carryFrom, isNewerResult, refreshFromInvite, type Edit } from './edit';
import { earlierVersions } from '../format/carry';
import { FILE_EXTENSION, pickFileText, pickFilesText, readFileText, readFilesText } from './files';
import { canUseFolders, connectFolder, forgetFolder, inviteFileName, onOpenedFiles, pickFolderBallots, readBallots, readNamed, rememberedFolder, resultsFileName } from './folder';
import { ballotsFromTexts, findOrganizer, readUpdate, unlockUpdate, type Update } from './groupFiles';
import { ImportDialog } from './ImportDialog';
import { TemplatesDialog } from './InfoDialogs';
import { hasChanges, inviteChanges, isOlderInvite } from './invites';
import { findSealer, forgetDecisionKey } from './keys';
import { decisionTitle } from './labels';
import { Library } from './Library';
import { takeReceived } from './received';
import { LockDialog, LockScreen, PassphraseDialog, PassphrasePrompt } from './Lock';
import { afterApproval } from './SharedFolder';
import { downloadBackup } from './backup';
import { forgetAllBackups, forgetBackup, getBackups } from './prefs';
import {
  deleteDecision,
  eraseEverything,
  forgetDataKey,
  isPersistent,
  listDecisions,
  lockOn,
  readLock,
  requestPersistence,
  saveDecision,
  setDataKey,
  storagePersisted,
  turnLockOff,
  turnLockOn,
} from './store';
import { Icon, useConfirm, useToast } from './ui';

type ErrorCode = FormatErrorCode | 'template-missing' | 'ballot-unknown' | 'bad-signature' | 'sealed-elsewhere';

type View =
  | { name: 'library' }
  | { name: 'decision'; id: string }
  /** `source`: where it came from; a built-in template is the app's own. */
  | { name: 'incoming'; env: Envelope; source: IncomingSource }
  /** `signed`: the invite's signature checked out. */
  | { name: 'incoming-invite'; env: InviteEnvelope; signed: boolean; source: 'link' | 'file' }
  | { name: 'review'; decisionId: string; ballots: ReceivedBallot[]; skipped: number }
  /** A link or file locked with a passphrase, waiting for it. Backups never come from links. */
  | { name: 'locked-share'; box: PassphraseEnvelope; source: 'link' | 'file' }
  | { name: 'error'; code: ErrorCode };

const errorCode = (e: unknown): FormatErrorCode => (e instanceof FormatError ? e.code : 'bad-data');

/** This person's copy of an invite they already started. */
const findJoined = (all: Iterable<Decision>, inv: Invite) =>
  [...all].find((d) => d.group?.role === 'participant' && d.group.sourceId === inv.decision.id && d.group.inviteId === inv.inviteId);

export function App() {
  useLang();
  const toast = useToast();
  const ask = useConfirm();
  const [decisions, setDecisions] = useState<Map<string, Decision>>(new Map());
  const decisionsRef = useRef(decisions);
  const [loaded, setLoaded] = useState(false);
  /** The library lock is on and the passphrase hasn't opened it yet. */
  const [locked, setLocked] = useState(false);
  const [lockEnabled, setLockEnabled] = useState(false);
  const [view, setView] = useState<View>({ name: 'library' });
  const [dialog, setDialog] = useState<null | 'templates' | 'import' | 'lock'>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [backups, setBackups] = useState(getBackups);
  /** A participant's results file is locked, and this device doesn't have its key yet. */
  const [unlocking, setUnlocking] = useState<{ id: string; box: PassphraseEnvelope } | null>(null);
  /** Scores just carried into a decision: enough to undo it while that decision hasn't changed since. */
  const [carried, setCarried] = useState<{ targetId: string; sourceId: string; title: string; count: number; before: Decision; after?: Decision } | null>(null);
  /** Decisions whose "carry your scores over" suggestion was set aside, for this visit. */
  const [notNow, setNotNow] = useState<ReadonlySet<string>>(new Set());
  const pending = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const commit = useCallback((next: Map<string, Decision>) => {
    decisionsRef.current = next;
    setDecisions(next);
  }, []);

  const loadLibrary = useCallback(async () => {
    const list = await listDecisions();
    commit(new Map(list.map((d) => [d.id, d])));
    setLoaded(true);
    // Only ask the browser to keep storage once there is something worth keeping.
    (list.length ? requestPersistence() : storagePersisted()).then(setPersisted);
  }, [commit]);

  // A locked library shows nothing, not even how many decisions it holds, until the passphrase opens it.
  useEffect(() => {
    readLock().then((meta) => {
      setLockEnabled(meta !== null);
      if (meta) setLocked(true);
      else loadLibrary();
    });
  }, [loadLibrary]);

  const backup = useCallback(async (id: string) => {
    const d = decisionsRef.current.get(id);
    if (!d) return;
    await downloadBackup(d);
    setBackups(getBackups());
  }, []);

  // Navigation uses history state only; the address never carries anything but shared data.
  const go = useCallback((next: View, replace = false) => {
    setView(next);
    const state = next.name === 'decision' ? { decisionId: next.id } : {};
    const url = appBase(location.href);
    if (replace) history.replaceState(state, '', url);
    else history.pushState(state, '', url);
  }, []);

  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      // Typing "#privacy" adds a history entry with no state. The page opens over the current screen, so
      // keep that screen, and note it on the new entry for when the page closes.
      if (e.state === null && readFragment(location.hash).type === 'privacy') {
        const shown = viewRef.current;
        history.replaceState(shown.name === 'decision' ? { decisionId: shown.id } : {}, '');
        return;
      }
      const id = (e.state as { decisionId?: unknown } | null)?.decisionId;
      setView(typeof id === 'string' && decisionsRef.current.has(id) ? { name: 'decision', id } : { name: 'library' });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /**
   * Where an incoming envelope opens. Signatures are checked here, before anything is shown. Nothing is
   * saved: every path ends at a screen with a button.
   */
  const viewFor = useCallback(async (env: AnyEnvelope, source: 'link' | 'file'): Promise<View> => {
    if (env.kind === 'ballot') {
      const d = findOrganizer(decisionsRef.current.values(), env.data);
      if (!d) return { name: 'error', code: 'ballot-unknown' };
      return { name: 'review', decisionId: d.id, ballots: [{ ballot: env.data, signature: await checkBallot(env.data) }], skipped: 0 };
    }
    if (env.kind === 'invite') {
      const signature = await checkInvite(env.data);
      if (signature === 'invalid') return { name: 'error', code: 'bad-signature' };
      return { name: 'incoming-invite', env, signed: signature === 'valid', source };
    }
    return { name: 'incoming', env, source };
  }, []);

  /**
   * Encrypted envelopes first: a passphrase-locked one waits for its passphrase; a sealed ballot opens
   * with this device's sealing key for that decision, if it has one.
   */
  const openIncoming = useCallback(
    async (incoming: Incoming, source: 'link' | 'file'): Promise<View> => {
      if (incoming.type === 'plain') return viewFor(incoming.env, source);
      const { box } = incoming;
      if (box.enc === 'passphrase') return { name: 'locked-share', box, source };
      const organizers = [...decisionsRef.current.values()].filter((d) => d.group?.role === 'organizer').map((d) => d.id);
      const found = await findSealer(box.to, organizers);
      if (!found) return { name: 'error', code: 'sealed-elsewhere' };
      const env = parseAnyEnvelopeText(await openSealed(box, found.sealer));
      if (env.kind !== 'ballot') return { name: 'error', code: 'invalid' };
      return viewFor(env, source);
    },
    [viewFor],
  );

  // Incoming links: "#d=..." (someone's decision, template, invite or ballot, maybe locked or sealed)
  // or "#t=name" (a built-in template). They open as a read-only preview or a review screen; nothing is
  // saved until the user says so.
  const readHash = useCallback(async () => {
    const req = readFragment(location.hash);
    // "#privacy" is shown over the current screen by LegalFromLink.
    if (req.type === 'none' || req.type === 'privacy') return;
    try {
      if (req.type === 'data') setView(await openIncoming(await decodeIncoming(req.payload), 'link'));
      else if (req.type === 'template') {
        const text = await loadTemplateText(req.name);
        if (!text) return setView({ name: 'error', code: 'template-missing' });
        const env = parseEnvelopeText(text);
        if (env.kind !== 'template') throw new FormatError('invalid');
        setView({ name: 'incoming', env, source: 'builtin' });
      } else setView({ name: 'error', code: 'bad-data' });
    } catch (e) {
      setView({ name: 'error', code: errorCode(e) });
    }
  }, [openIncoming]);

  // Wait for the library: a ballot link needs the organizer's decision to land on.
  useEffect(() => {
    if (!loaded) return;
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, [loaded, readHash]);

  const persist = useCallback((d: Decision) => {
    clearTimeout(pending.current.get(d.id));
    pending.current.set(
      d.id,
      setTimeout(() => {
        pending.current.delete(d.id);
        saveDecision(d);
      }, 300),
    );
  }, []);

  /** Writes every edit still waiting for its save. */
  const flushSaves = useCallback(async () => {
    const saves: Promise<void>[] = [];
    for (const [id, timer] of pending.current) {
      clearTimeout(timer);
      const d = decisionsRef.current.get(id);
      if (d) saves.push(saveDecision(d));
    }
    pending.current.clear();
    await Promise.all(saves);
  }, []);

  useEffect(() => {
    const flush = () => void flushSaves();
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [flushSaves]);

  // The library lock. The passphrase is used, then forgotten: only the wrapped data key is stored.
  const unlock = async (passphrase: string) => {
    const meta = await readLock();
    if (!meta) return;
    setDataKey(await openLock(meta, passphrase));
    setLocked(false);
    await loadLibrary();
  };

  const lockNow = async () => {
    await flushSaves();
    forgetDataKey();
    commit(new Map());
    setLoaded(false);
    setLocked(true);
    go({ name: 'library' }, true);
  };

  const turnOn = async (passphrase: string) => {
    await flushSaves();
    const { meta, key } = await createLock(passphrase);
    await turnLockOn(meta, key);
    setLockEnabled(true);
    toast(t('lock.turnedOn'));
  };

  const turnOff = async (passphrase: string) => {
    const meta = await readLock();
    if (!meta) return;
    // The passphrase is asked again, so nobody at an unlocked screen can quietly remove the lock.
    await openLock(meta, passphrase);
    await flushSaves();
    await turnLockOff();
    setLockEnabled(lockOn());
    toast(t('lock.turnedOff'));
  };

  const erase = async () => {
    await eraseEverything();
    forgetAllBackups();
    setBackups(getBackups());
    setLockEnabled(false);
    setLocked(false);
    await loadLibrary();
  };

  const add = useCallback(
    (d: Decision) => {
      const next = new Map(decisionsRef.current);
      next.set(d.id, d);
      commit(next);
      saveDecision(d);
      requestPersistence().then(setPersisted);
      go({ name: 'decision', id: d.id }, true);
    },
    [commit, go],
  );

  /** Applies an edit and returns the decision as it is now. */
  const edit = useCallback(
    (id: string, change: Edit): Decision | undefined => {
      const current = decisionsRef.current.get(id);
      if (!current) return undefined;
      const updated = change(current);
      if (updated === current) return current;
      const next = new Map(decisionsRef.current);
      next.set(id, updated);
      commit(next);
      persist(updated);
      return updated;
    },
    [commit, persist],
  );

  /** Deletes a decision after asking. `leave`: go back to the library (not when deleting another decision from a decision's page). */
  const remove = useCallback(
    async (id: string, { leave = true, message }: { leave?: boolean; message?: string } = {}): Promise<boolean> => {
      const d = decisionsRef.current.get(id);
      if (!d) return false;
      const ok = await ask({ title: t('decision.delete'), message: message ?? t('library.confirmDelete', { title: decisionTitle(d) }), confirmLabel: t('decision.delete'), danger: true });
      if (!ok) return false;
      clearTimeout(pending.current.get(id));
      const next = new Map(decisionsRef.current);
      next.delete(id);
      commit(next);
      await deleteDecision(id);
      await forgetDecisionKey(id);
      await forgetFolder(id);
      forgetBackup(id);
      setBackups(getBackups());
      if (leave) go({ name: 'library' }, true);
      return true;
    },
    [commit, go, ask],
  );

  /**
   * A file from outside, read the one checked way (size-capped), then opened like any incoming link:
   * a read-only preview or a review screen, nothing saved. Picked, dropped on the page, opened with
   * the installed app, or shared to it from another app.
   */
  const openText = useCallback(
    async (read: () => Promise<string | null>) => {
      try {
        const text = await read();
        if (text !== null) go(await openIncoming(parseIncomingText(text), 'file'));
      } catch (e) {
        setView({ name: 'error', code: errorCode(e) });
      }
    },
    [go, openIncoming],
  );

  const openFile = () => openText(() => pickFileText(`${FILE_EXTENSION},.json,application/json`));

  /** Several ballot files for the organizer's decision; files that aren't ballots for it are counted, not opened. */
  const reviewBallots = async (d: Decision, read: { texts: string[]; failed: number }) => {
    const { ballots, skipped } = await ballotsFromTexts(d, read.texts);
    if (ballots.length === 0) return toast(t('review.noneFound'));
    go({ name: 'review', decisionId: d.id, ballots, skipped: skipped + read.failed });
  };

  /**
   * Carrying scores into a decision from another of this person's decisions. While it has no scores
   * yet, a likely earlier version is suggested; right after carrying, Undo applies until it changes again.
   */
  const carryProps = (current: Decision) => {
    const others = [...decisions.values()].filter((x) => x.id !== current.id);
    const unscored = current.scores.length + current.pugh.length === 0 && !current.carriedFrom?.length;
    const earlier = unscored && !notNow.has(current.id) ? earlierVersions(current, others)[0] : undefined;
    const suggested = earlier && decisions.get(earlier.id);
    const here = carried?.targetId === current.id ? carried : null;
    return {
      others,
      ...(earlier && suggested && { suggested: { decision: suggested, why: earlier.why } }),
      ...(here && {
        done: { ...(decisions.get(here.sourceId) && { source: decisions.get(here.sourceId)! }), title: here.title, count: here.count, canUndo: current === here.after },
      }),
      onCarry: (source: Decision, choice: Parameters<typeof carryFrom>[1], count: number) => {
        const after = edit(current.id, carryFrom(source, choice));
        setCarried({ targetId: current.id, sourceId: source.id, title: decisionTitle(source), count, before: current, ...(after && { after }) });
      },
      onDismiss: () => setNotNow((ids) => new Set(ids).add(current.id)),
      onUndo: () => {
        if (!here) return;
        edit(current.id, () => here.before);
        setCarried(null);
        toast(t('carry.undone'));
      },
      onDeleteSource: async () => {
        if (!here) return;
        const message = t('carry.confirmDelete', { title: here.title, newer: decisionTitle(current) });
        if (await remove(here.sourceId, { leave: false, message })) setCarried(null);
      },
      onCloseDone: () => setCarried(null),
    };
  };

  /** The organizer picks several ballot files at once. */
  const openBallots = async (d: Decision) => {
    const picked = await pickFilesText(`${FILE_EXTENSION},.json,application/json`);
    if (picked) await reviewBallots(d, picked);
  };

  // Files from other apps, once the library is there (a ballot needs its decision): opened with the
  // installed app (a double-click on a computer), or shared to it from a phone's share menu.
  useEffect(() => {
    if (!loaded) return;
    onOpenedFiles((file) => openText(() => readFileText(file)));
    takeReceived().then((file) => file && openText(() => readFileText(file)));
  }, [loaded, openText]);

  // Files dropped anywhere on the page: one opens like "Open a file"; several, on an organizer's
  // decision, are read as ballots. The page says "Drop to open" while files are over it.
  const dropped = useRef<(files: File[]) => void>(() => {});
  useEffect(() => {
    dropped.current = (files) => {
      if (files.length === 1) return void openText(() => readFileText(files[0]!));
      const d = view.name === 'decision' ? decisions.get(view.id) : undefined;
      if (d?.group?.role !== 'organizer') return toast(t('drop.oneFile'));
      readFilesText(files).then((read) => reviewBallots(d, read));
    };
  });
  useEffect(() => {
    if (locked) return;
    const body = document.body;
    let depth = 0;
    const files = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
    const show = (on: boolean) => {
      body.classList.toggle('dropping', on);
      if (on) body.dataset.dropHint = t('drop.hint');
    };
    const enter = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      depth++;
      show(true);
    };
    const over = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'copy';
    };
    const leave = (e: DragEvent) => {
      if (!files(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) show(false);
    };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      depth = 0;
      show(false);
      const list = [...(e.dataTransfer?.files ?? [])];
      if (list.length) dropped.current(list);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      show(false);
    };
  }, [locked]);

  /** The organizer checks the shared folder (or, without folder access, picks it): only ballots that bring something new go to review. */
  const collectBallots = async (d: Decision) => {
    try {
      const folder = canUseFolders() ? await rememberedFolder(d.id) : null;
      const read = folder ? await readBallots(folder) : await pickFolderBallots();
      if (!read) return;
      if (read === 'denied') return toast(t('folder.denied'));
      const { ballots, skipped, known } = await ballotsFromTexts(d, read.texts, true);
      if (ballots.length === 0) return toast(known ? t('folder.noNew', { count: known }) : t('folder.noBallots'));
      go({ name: 'review', decisionId: d.id, ballots, skipped: skipped + read.failed });
    } catch {
      toast(t('folder.failed'));
    }
  };

  /** Participant: what one file brings their copy. Returns a line to show, or null when it opened a screen or dialog. */
  const applyUpdate = async (id: string, update: Update): Promise<string | null> => {
    const d = decisionsRef.current.get(id);
    const g = d?.group;
    if (!d || g?.role !== 'participant') return null;
    switch (update.type) {
      case 'results':
        if (!isNewerResult(d, update.at)) return t('updates.none');
        edit(id, applyFolderResults(update.result, update.at));
        return t('updates.results', { count: update.result.ballots });
      case 'invite':
        // A newer invite opens on the usual screen, which lists what changed. The same or an older one needs nothing.
        if (g.inviteVersion && update.env.data.decision.updatedAt <= g.inviteVersion) return t('updates.upToDate');
        go(await viewFor(update.env, 'file'));
        return null;
      case 'locked':
        setUnlocking({ id, box: update.box });
        return null;
      case 'refused':
        return t(`updates.refused.${update.reason}`);
    }
  };

  /**
   * Participant: "Check for updates". From the shared folder where this browser can use one (picked
   * once, then remembered): the group's results and the invite. Elsewhere, the person picks the file.
   */
  const checkUpdates = async (id: string) => {
    const d = decisionsRef.current.get(id);
    const g = d?.group;
    if (!d || g?.role !== 'participant' || !g.sourceId) return;
    try {
      let texts: string[];
      if (canUseFolders()) {
        const folder = (await rememberedFolder(id)) ?? (await connectFolder(id));
        if (!folder) return;
        const results = await readNamed(folder, resultsFileName(g.sourceId));
        if (results === 'denied') return toast(t('folder.denied'));
        const invite = await readNamed(folder, inviteFileName(g.sourceId));
        texts = [results, invite].filter((x): x is string => typeof x === 'string' && x !== 'denied');
        if (results === null) {
          // No results (yet, or the organizer keeps them): a newer invite may still be there.
          const resultsInFolder = (g.settings.folderResults ?? 'never') !== 'never';
          if (!texts.length) return toast(resultsInFolder ? t('updates.noFile') : t('updates.nothing'));
          const said = await applyUpdate(id, await readUpdate(d, texts[0]!));
          if (said) toast(resultsInFolder ? t('updates.noFile') : said);
          return;
        }
      } else {
        const text = await pickFileText(`${FILE_EXTENSION},.json,application/json`);
        if (text === null) return;
        texts = [text];
      }
      // Results first, then the invite: a newer invite opens its own screen.
      let line: string | null = null;
      for (const text of texts) {
        const said = await applyUpdate(id, await readUpdate(d, text));
        line ??= said;
      }
      if (line) toast(line);
    } catch {
      toast(t('updates.failed'));
    }
  };

  const pickTemplate = async (name: string) => {
    setDialog(null);
    try {
      const text = await loadTemplateText(name);
      if (!text) return setView({ name: 'error', code: 'template-missing' });
      go({ name: 'incoming', env: parseEnvelopeText(text), source: 'builtin' });
    } catch (e) {
      setView({ name: 'error', code: errorCode(e) });
    }
  };

  if (locked) return <LockScreen onUnlock={unlock} onErase={erase} />;

  if (view.name === 'locked-share') {
    const { box, source } = view;
    return (
      <PassphrasePrompt
        backup={Boolean(box.wrappedKey)}
        onOpen={async (passphrase) => {
          const inner = await openWithPassphrase(box, passphrase);
          try {
            const env = parseAnyEnvelopeText(inner);
            if (source === 'link' && env.kind === 'backup') throw new FormatError('invalid', 'Backups cannot travel in links');
            setView(await viewFor(env, source));
          } catch (e) {
            setView({ name: 'error', code: errorCode(e) });
          }
        }}
        onCancel={() => go({ name: 'library' }, true)}
      />
    );
  }

  if (view.name === 'error') {
    return (
      <div className="error-page">
        <Icon name="warn" size={32} />
        <h1>{t('error.title')}</h1>
        <p>{t(`error.${view.code}`)}</p>
        <button className="button primary" onClick={() => go({ name: 'library' }, true)}>
          {t('error.back')}
        </button>
      </div>
    );
  }

  if (view.name === 'review') {
    const d = decisions.get(view.decisionId);
    if (d) {
      return (
        <BallotReview
          d={d}
          ballots={view.ballots}
          skipped={view.skipped}
          onApprove={(chosen) => {
            const updated = edit(d.id, addBallots(chosen));
            toast(t('review.added', { count: chosen.length }));
            go({ name: 'decision', id: d.id }, true);
            if (updated) void afterApproval(updated, (change) => edit(d.id, change), toast);
          }}
          onDiscard={() => go({ name: 'decision', id: d.id }, true)}
        />
      );
    }
  }

  if (view.name === 'incoming-invite') {
    const invite = view.env.data;
    const { signed, source } = view;
    const joined = findJoined(decisions.values(), invite);
    // Someone who already joined: an older invite changes nothing; a newer one says what it changes.
    const older = joined ? isOlderInvite(joined, invite) : false;
    const changes = joined && !older ? inviteChanges(joined, invite) : undefined;
    return (
      <DecisionView
        d={{ ...invite.decision, ...(invite.result && { groupResult: invite.result }) }}
        incoming={{
          kind: 'invite',
          source,
          invite: {
            settings: invite.settings,
            ...(invite.organizerName && { organizerName: invite.organizerName }),
            ...(signed && invite.key && { organizerKey: invite.key }),
            joined: Boolean(joined),
            // Mirrors joinInvite: only a signed invite's sealing key is used.
            sealed: signed && Boolean(invite.sealKey),
            older,
            ...(changes && { changes }),
          },
          onSave: () => {
            if (joined) {
              if (!older) {
                edit(joined.id, refreshFromInvite(invite, signed));
                if (changes && hasChanges(changes)) toast(t('incoming.updatedToast'));
              }
              go({ name: 'decision', id: joined.id }, true);
            } else {
              add(joinInvite(invite, getLang(), signed));
              toast(t('incoming.joined'));
            }
          },
          onDiscard: () => go({ name: 'library' }, true),
        }}
        onEdit={() => {}}
        onBack={() => go({ name: 'library' }, true)}
        onBackup={() => {}}
        onDuplicate={() => {}}
        onDelete={() => {}}
      />
    );
  }

  if (view.name === 'incoming') {
    const { env, source } = view;
    return (
      <DecisionView
        d={env.data}
        incoming={{
          kind: env.kind,
          source,
          onSave: () => {
            add(adopt(env.data, getLang(), env.kind === 'backup' ? 'backup' : 'file'));
            toast(t('incoming.saved'));
          },
          onDiscard: () => go({ name: 'library' }, true),
        }}
        onEdit={() => {}}
        onBack={() => go({ name: 'library' }, true)}
        onBackup={() => {}}
        onDuplicate={() => {}}
        onDelete={() => {}}
      />
    );
  }

  const current = view.name === 'decision' ? decisions.get(view.id) : undefined;
  if (current) {
    const unlockingHere = unlocking?.id === current.id ? unlocking : null;
    return (
      <>
      {unlockingHere && (
        <PassphraseDialog
          title={t('updates.lockedTitle')}
          text={t('updates.lockedText')}
          onClose={() => setUnlocking(null)}
          onSubmit={async (passphrase) => {
            const update = await unlockUpdate(current, unlockingHere.box, passphrase);
            setUnlocking(null);
            const line = await applyUpdate(current.id, update);
            if (line) toast(line);
          }}
        />
      )}
      <DecisionView
        d={current}
        onEdit={(change) => edit(current.id, change)}
        onBack={() => go({ name: 'library' })}
        onBackup={() => backup(current.id)}
        onDuplicate={() => add({ ...adopt(current, getLang(), 'duplicate'), title: t('decision.copyOf', { title: decisionTitle(current) }) })}
        onDelete={() => remove(current.id)}
        onOpenBallots={() => openBallots(current)}
        onCollectBallots={() => collectBallots(current)}
        onCheckUpdates={() => checkUpdates(current.id)}
        carry={carryProps(current)}
      />
      </>
    );
  }

  return (
    <>
      <Library
        decisions={[...decisions.values()]}
        persistent={isPersistent()}
        persisted={persisted}
        backups={backups}
        onBackup={backup}
        onOpen={(id) => go({ name: 'decision', id })}
        onNew={() => add(emptyDecision(getLang()))}
        onTemplates={() => setDialog('templates')}
        onImportTable={() => setDialog('import')}
        onOpenFile={openFile}
        onDelete={remove}
        lockEnabled={lockEnabled}
        onLockSettings={() => setDialog('lock')}
        onLockNow={lockNow}
      />
      {dialog === 'templates' && <TemplatesDialog onPick={pickTemplate} onClose={() => setDialog(null)} />}
      {dialog === 'lock' && <LockDialog on={lockEnabled} onTurnOn={turnOn} onTurnOff={turnOff} onLockNow={lockNow} onClose={() => setDialog(null)} />}
      {dialog === 'import' && (
        <ImportDialog
          onCreate={(d) => {
            setDialog(null);
            add(d);
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
