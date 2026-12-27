import NetInfo from '@react-native-community/netinfo';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, useColorScheme } from 'react-native';
import { getLocalRepository, type LocalRepository } from '@/db';
import { formatMoney } from '@/domain/money';
import { calculateGroupBalances, type GroupBalanceReport } from '@/domain/settlement';
import type {
  ActivityLogRecord,
  AppPreferences,
  CurrencyCode,
  ExpenseBundle,
  GroupInviteRecord,
  GroupMemberRecord,
  GroupRecord,
  GroupType,
  GuestIdentity,
  LanguageCode,
  MemberRole,
  SettlementRecord,
  ThemePreference,
} from '@/domain/types';
import { getTranslations, type TranslationDict } from '@/i18n/translations';
import { ensureGuestSession, linkEmailToGuestAccount } from '@/services/auth/guestAuth';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { registerSupportedBackgroundSync } from '@/sync/backgroundSync';
import { SupabaseRemoteGateway } from '@/sync/SupabaseRemoteGateway';
import type { InvitePreviewResult } from '@/sync/remoteGateway';
import { SyncEngine, type SyncStateSnapshot } from '@/sync/SyncEngine';
import { DarkPalette, LightPalette, type AppPalette } from '@/theme/tokens';
import { generateInviteTokenPair, generateUuid } from '@/utils/crypto';
import { triggerHaptic } from '@/utils/haptics';
import {
  type BrowserNotificationPermissionState,
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  showBrowserNotification,
} from '@/utils/notifications';

const PREFS_KEY = 'app_preferences_v1';

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'success' | 'error';
}

export interface GroupOverviewItem {
  group: GroupRecord;
  members: GroupMemberRecord[];
  expenseCount: number;
  myMemberId: string | null;
  myNetBalanceMinor: number;
  balanceReport: GroupBalanceReport;
}

interface AppContextValue {
  ready: boolean;
  repo: LocalRepository;
  identity: GuestIdentity | null;
  preferences: AppPreferences;
  palette: AppPalette;
  t: TranslationDict;
  groups: GroupOverviewItem[];
  recentActivity: ActivityLogRecord[];
  syncState: SyncStateSnapshot;
  subscribeDataChanges: (listener: () => void) => () => void;
  supabaseConfigured: boolean;
  browserNotifStatus: BrowserNotificationPermissionState;
  enableBrowserNotifications: () => Promise<BrowserNotificationPermissionState>;
  toast: ToastMessage | null;
  showToast: (message: string, tone?: 'success' | 'error') => void;

  refreshAll: () => Promise<void>;
  syncNow: () => Promise<void>;
  clearConflicts: () => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  setThemePreference: (theme: ThemePreference) => Promise<void>;
  linkEmail: (email: string) => Promise<{ ok: true } | { ok: false; message: string }>;

  createGroup: (input: {
    name: string;
    type: GroupType;
    currency: CurrencyCode;
    allowMemberEditAll: boolean;
    ownerDisplayName?: string;
    ownerMemberCount?: number;
    friendNames: (string | { displayName: string; memberCount?: number })[];
  }) => Promise<GroupRecord>;

  updateGroup: (
    group: GroupRecord,
    patch: Partial<Pick<GroupRecord, 'name' | 'type' | 'currency' | 'allowMemberEditAll'>>,
  ) => Promise<void>;

  deleteGroup: (group: GroupRecord) => Promise<void>;
  rotateInvite: (groupId: string) => Promise<GroupInviteRecord>;
  revokeInvites: (groupId: string) => Promise<void>;

  addMember: (
    groupId: string,
    displayName: string,
    memberCount?: number,
  ) => Promise<GroupMemberRecord>;
  updateMember: (
    member: GroupMemberRecord,
    patch: Partial<Pick<GroupMemberRecord, 'displayName' | 'role' | 'memberCount'>>,
  ) => Promise<void>;
  removeMember: (member: GroupMemberRecord) => Promise<void>;

  saveExpense: (bundle: ExpenseBundle, isNew: boolean) => Promise<void>;
  deleteExpense: (expenseId: string, groupId: string) => Promise<void>;

  saveSettlement: (settlement: SettlementRecord, isNew: boolean) => Promise<void>;
  deleteSettlement: (settlementId: string, groupId: string) => Promise<void>;

  previewInviteToken: (rawToken: string) => Promise<InvitePreviewResult | null>;
  joinGroupByToken: (
    rawToken: string,
    displayName: string,
    claimMemberId?: string,
  ) => Promise<{ group: GroupRecord; member: GroupMemberRecord }>;
}

const DEFAULT_PREFS: AppPreferences = {
  displayName: '',
  language: 'en',
  theme: 'system',
  deviceId: '',
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [repo] = useState<LocalRepository>(() => getLocalRepository());
  const [gateway] = useState<SupabaseRemoteGateway>(() => new SupabaseRemoteGateway());
  const [syncEngine] = useState<SyncEngine>(() => new SyncEngine(repo, gateway));

  const [ready, setReady] = useState(false);
  const [identity, setIdentity] = useState<GuestIdentity | null>(null);
  const identityUserIdRef = useRef<string | null>(null);
  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFS);
  const [groups, setGroups] = useState<GroupOverviewItem[]>([]);
  const [recentActivity, setRecentActivity] = useState<ActivityLogRecord[]>([]);
  const [syncState, setSyncState] = useState<SyncStateSnapshot>(() => syncEngine.getState());
  const [browserNotifStatus, setBrowserNotifStatus] = useState<BrowserNotificationPermissionState>(() =>
    getBrowserNotificationPermission(),
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const languageRef = useRef<LanguageCode>(DEFAULT_PREFS.language);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    if (tone === 'success') {
      triggerHaptic('success');
    }
    const id = generateUuid();
    setToast({ id, message, tone });
    toastTimerRef.current = setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 2600);
  }, []);

  useEffect(() => {
    identityUserIdRef.current = identity?.userId ?? null;
  }, [identity?.userId]);

  useEffect(() => {
    languageRef.current = preferences.language;
  }, [preferences.language]);

  const enableBrowserNotifications = useCallback(async () => {
    const next = await requestBrowserNotificationPermission();
    setBrowserNotifStatus(next);
    return next;
  }, []);

  const subscribeDataChanges = useCallback(
    (listener: () => void) => syncEngine.subscribeDataChanges(listener),
    [syncEngine],
  );

  const loadLocalSnapshot = useCallback(
    async (userId: string | null) => {
      const [groupList, logs] = await Promise.all([
        repo.listGroups(false),
        repo.listActivityLogs(undefined, 80),
      ]);

      const overviews: GroupOverviewItem[] = await Promise.all(
        groupList.map(async (group) => {
          const [members, expenses, settlements] = await Promise.all([
            repo.listMembers(group.id, false),
            repo.listExpenses(group.id, false),
            repo.listSettlements(group.id, false),
          ]);
          const balanceReport = calculateGroupBalances(
            group.currency,
            members,
            expenses,
            settlements,
          );
          const myMember = userId
            ? members.find((m) => m.userId === userId) ??
              members.find((m) => m.role === 'owner') ??
              null
            : null;
          const myBalance = myMember
            ? balanceReport.memberBalances.find((b) => b.memberId === myMember.id)
            : undefined;

          return {
            group,
            members,
            expenseCount: expenses.length,
            myMemberId: myMember?.id ?? null,
            myNetBalanceMinor: myBalance?.netBalanceMinor ?? 0,
            balanceReport,
          };
        }),
      );

      setGroups(overviews);
      setRecentActivity(logs);
    },
    [repo],
  );

  const refreshAll = useCallback(async () => {
    await loadLocalSnapshot(identity?.userId ?? null);
    await syncEngine.refreshOutboxSummary();
  }, [identity?.userId, loadLocalSnapshot, syncEngine]);

  useEffect(() => {
    let active = true;

    const unsubState = syncEngine.subscribe((next) => {
      if (active) setSyncState(next);
    });

    const unsubData = syncEngine.subscribeDataChanges(() => {
      if (active) {
        void loadLocalSnapshot(identityUserIdRef.current);
      }
    });

    const unsubActivity = syncEngine.subscribeRemoteActivity(({ group, members, logs }) => {
      if (!active) return;
      const myUserId = identityUserIdRef.current;
      const externalLogs = logs.filter((l) => l.actorUserId !== myUserId);
      if (externalLogs.length === 0) return;

      const latest = externalLogs[0];
      const actor =
        members.find((m) => m.id === latest.actorMemberId)?.displayName ??
        (latest.payload.display_name ? String(latest.payload.display_name) : 'Member');
      const gName = group?.name ?? 'SplitKaro';
      const cur = (latest.payload.currency as CurrencyCode | undefined) ?? group?.currency ?? 'INR';
      const amtMinor =
        typeof latest.payload.amount_minor === 'number' ? latest.payload.amount_minor : null;
      const amtText = amtMinor !== null ? formatMoney(amtMinor, cur, { omitZeroDecimals: true }) : '';
      const desc = latest.payload.description ? String(latest.payload.description) : '';
      const isHi = languageRef.current === 'hi';

      let msg = `${actor} updated ${gName}`;
      if (latest.action === 'expense_created') {
        msg = isHi
          ? `${actor} ने "${desc}" (${amtText}) जोड़ा · ${gName}`
          : `${actor} added "${desc}" (${amtText}) · ${gName}`;
      } else if (latest.action === 'expense_updated') {
        msg = isHi
          ? `${actor} ने "${desc}" (${amtText}) अपडेट किया · ${gName}`
          : `${actor} updated "${desc}" (${amtText}) · ${gName}`;
      } else if (latest.action === 'expense_deleted') {
        msg = isHi
          ? `${actor} ने "${desc}" हटाया · ${gName}`
          : `${actor} deleted "${desc}" · ${gName}`;
      } else if (latest.action === 'settlement_recorded') {
        msg = isHi
          ? `${actor} ने ${amtText} का हिसाब दर्ज किया · ${gName}`
          : `${actor} recorded settlement ${amtText} · ${gName}`;
      } else if (latest.action === 'member_joined') {
        const joinedName = latest.payload.display_name
          ? String(latest.payload.display_name)
          : actor;
        msg = isHi
          ? `${joinedName} ग्रुप "${gName}" में जुड़ गए`
          : `${joinedName} joined "${gName}"`;
      } else if (latest.action === 'member_added') {
        const addedName = latest.payload.display_name
          ? String(latest.payload.display_name)
          : 'New member';
        msg = isHi
          ? `${actor} ने ${addedName} को जोड़ा · ${gName}`
          : `${actor} added ${addedName} · ${gName}`;
      } else if (latest.action === 'group_deleted') {
        const deletedName = latest.payload.name ? String(latest.payload.name) : gName;
        msg = isHi
          ? `${actor} ने ग्रुप "${deletedName}" हटा दिया`
          : `${actor} deleted group "${deletedName}"`;
      }

      showToast(msg);
      showBrowserNotification(gName, msg, latest.id);
    });

    async function bootstrap() {
      try {
        await repo.init();

        let prefs: AppPreferences = {
          ...DEFAULT_PREFS,
          deviceId: generateUuid(),
        };
        const rawPrefs = await repo.getMetadata(PREFS_KEY);
        if (rawPrefs) {
          try {
            prefs = { ...prefs, ...(JSON.parse(rawPrefs) as Partial<AppPreferences>) };
          } catch {
            // keep defaults
          }
        } else {
          await repo.setMetadata(PREFS_KEY, JSON.stringify(prefs));
        }

        const guest = await ensureGuestSession(repo);
        if (!active) return;

        identityUserIdRef.current = guest.identity.userId;
        languageRef.current = prefs.language;
        setPreferences(prefs);
        setIdentity(guest.identity);
        await loadLocalSnapshot(guest.identity.userId);
        await syncEngine.refreshOutboxSummary();
        setReady(true);

        const net = await NetInfo.fetch();
        const online = Boolean(net.isConnected && net.isInternetReachable !== false);
        await syncEngine.setOnline(online);
        if (online) {
          void syncEngine.syncAll(Boolean(guest.previousLocalUserId));
        }

        void registerSupportedBackgroundSync(async () => {
          await syncEngine.syncAll(false);
        });
      } catch (err) {
        console.warn('SplitKaro bootstrap error:', err);
        if (active) {
          setReady(true);
        }
      }
    }

    void bootstrap();

    const unsubNetInfo = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      void syncEngine.setOnline(online);
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void ensureGuestSession(repo).then((res) => {
          if (active) setIdentity(res.identity);
          return syncEngine.syncAll(false);
        });
      }
    });

    const handleWebVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void syncEngine.syncAll(false);
      }
    };
    const handleWebOnline = () => {
      void syncEngine.setOnline(true);
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleWebVisibility);
      window.addEventListener('focus', handleWebVisibility);
      window.addEventListener('online', handleWebOnline);
    }

    const interval = setInterval(() => {
      if (AppState.currentState === 'active') {
        void syncEngine.syncAll(false);
      }
    }, 12_000);

    return () => {
      active = false;
      unsubState();
      unsubData();
      unsubActivity();
      unsubNetInfo();
      appStateSub.remove();
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleWebVisibility);
        window.removeEventListener('focus', handleWebVisibility);
        window.removeEventListener('online', handleWebOnline);
      }
      clearInterval(interval);
      syncEngine.dispose();
    };
  }, [loadLocalSnapshot, repo, showToast, syncEngine]);

  const persistPrefs = useCallback(
    async (next: AppPreferences) => {
      setPreferences(next);
      await repo.setMetadata(PREFS_KEY, JSON.stringify(next));
    },
    [repo],
  );

  const updateDisplayName = useCallback(
    async (name: string) => {
      const clean = name.trim();
      await persistPrefs({ ...preferences, displayName: clean });
      if (!identity || !clean) return;

      const allMembers = await repo.listAllMembers();
      const myMembers = allMembers.filter(
        (m) => m.userId === identity.userId && m.status === 'active' && m.displayName !== clean,
      );
      for (const m of myMembers) {
        await repo.upsertMemberLocal(
          { ...m, displayName: clean },
          false,
          identity.userId,
          m.id,
        );
      }
      await loadLocalSnapshot(identity.userId);
      void syncEngine.syncAll(false);
    },
    [identity, loadLocalSnapshot, persistPrefs, preferences, repo, syncEngine],
  );

  const setLanguage = useCallback(
    async (language: LanguageCode) => {
      await persistPrefs({ ...preferences, language });
    },
    [persistPrefs, preferences],
  );

  const setThemePreference = useCallback(
    async (theme: ThemePreference) => {
      await persistPrefs({ ...preferences, theme });
    },
    [persistPrefs, preferences],
  );

  const linkEmail = useCallback(
    async (email: string) => {
      const res = await linkEmailToGuestAccount(email);
      if (res.ok) {
        const refreshed = await ensureGuestSession(repo);
        setIdentity(refreshed.identity);
      }
      return res;
    },
    [repo],
  );

  const findMyMemberId = useCallback(
    async (groupId: string): Promise<string | null> => {
      if (!identity) return null;
      const members = await repo.listMembers(groupId, false);
      return (
        members.find((m) => m.userId === identity.userId)?.id ??
        members.find((m) => m.role === 'owner')?.id ??
        null
      );
    },
    [identity, repo],
  );

  const createGroup = useCallback(
    async (input: {
      name: string;
      type: GroupType;
      currency: CurrencyCode;
      allowMemberEditAll: boolean;
      ownerDisplayName?: string;
      ownerMemberCount?: number;
      friendNames: (string | { displayName: string; memberCount?: number })[];
    }) => {
      const guest = identity ?? (await ensureGuestSession(repo)).identity;
      const tokenPair = await generateInviteTokenPair();
      const groupId = generateUuid();
      const ownerMemberId = generateUuid();
      const inviteId = generateUuid();
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const resolvedOwnerName =
        input.ownerDisplayName?.trim() ||
        preferences.displayName.trim() ||
        (input.type === 'family' ? 'Our Family' : 'You');

      const initialParticipants = input.friendNames
        .map((entry) =>
          typeof entry === 'string'
            ? { displayName: entry.trim(), memberCount: 1 }
            : {
                displayName: entry.displayName.trim(),
                memberCount: Math.max(1, entry.memberCount ?? 1),
              },
        )
        .filter((e) => Boolean(e.displayName))
        .map((e) => ({
          memberId: generateUuid(),
          displayName: e.displayName,
          memberCount: e.memberCount,
        }));

      const result = await repo.createGroupOfflineFirst({
        groupId,
        name: input.name,
        type: input.type,
        currency: input.currency,
        ownerUserId: guest.userId,
        ownerMemberId,
        ownerDisplayName: resolvedOwnerName,
        ownerMemberCount: Math.max(1, input.ownerMemberCount ?? 1),
        allowMemberEditAll: input.allowMemberEditAll,
        inviteId,
        inviteTokenHash: tokenPair.tokenHash,
        inviteRawTokenLocal: tokenPair.rawToken,
        inviteCodeHint: tokenPair.codeHint,
        inviteExpiresAt: expiresAt,
        initialFriendNames: initialParticipants,
      });

      await loadLocalSnapshot(guest.userId);
      await syncEngine.refreshOutboxSummary();
      void syncEngine.syncAll(false);
      return result.group;
    },
    [identity, loadLocalSnapshot, preferences.displayName, repo, syncEngine],
  );

  const updateGroup = useCallback(
    async (
      group: GroupRecord,
      patch: Partial<Pick<GroupRecord, 'name' | 'type' | 'currency' | 'allowMemberEditAll'>>,
    ) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(group.id);
      await repo.saveGroupUpdate(
        { ...group, ...patch },
        userId,
        actorMemberId,
        false,
      );
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const deleteGroup = useCallback(
    async (group: GroupRecord) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(group.id);
      await repo.saveGroupUpdate(group, userId, actorMemberId, true);
      await loadLocalSnapshot(identity?.userId ?? null);
      await syncEngine.syncAll(true);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const rotateInvite = useCallback(
    async (groupId: string) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(groupId);
      const pair = await generateInviteTokenPair();
      const now = new Date().toISOString();
      const invite: GroupInviteRecord = {
        id: generateUuid(),
        groupId,
        tokenHash: pair.tokenHash,
        rawTokenLocal: pair.rawToken,
        codeHint: pair.codeHint,
        createdByUserId: userId,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        revokedAt: null,
        maxUses: 100,
        useCount: 0,
        createdAt: now,
      };
      await repo.saveInviteRotation(invite, userId, actorMemberId, true);
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
      return invite;
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const revokeInvites = useCallback(
    async (groupId: string) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(groupId);
      await repo.revokeGroupInvitesLocal(groupId, userId, actorMemberId);
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const addMember = useCallback(
    async (groupId: string, displayName: string, memberCount = 1) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(groupId);
      const now = new Date().toISOString();
      const member: GroupMemberRecord = {
        id: generateUuid(),
        groupId,
        userId: null,
        displayName: displayName.trim(),
        memberCount: Math.max(1, memberCount),
        role: 'member',
        status: 'active',
        revision: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await repo.upsertMemberLocal(member, true, userId, actorMemberId);
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
      return member;
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const updateMember = useCallback(
    async (
      member: GroupMemberRecord,
      patch: Partial<Pick<GroupMemberRecord, 'displayName' | 'role' | 'memberCount'>>,
    ) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(member.groupId);
      const nextRole: MemberRole = patch.role ?? member.role;
      await repo.upsertMemberLocal(
        {
          ...member,
          displayName: patch.displayName ? patch.displayName.trim() : member.displayName,
          memberCount:
            patch.memberCount !== undefined
              ? Math.max(1, patch.memberCount)
              : member.memberCount ?? 1,
          role: nextRole,
        },
        false,
        userId,
        actorMemberId,
      );
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const removeMember = useCallback(
    async (member: GroupMemberRecord) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(member.groupId);
      await repo.upsertMemberLocal(
        {
          ...member,
          status: 'removed',
          deletedAt: new Date().toISOString(),
        },
        false,
        userId,
        actorMemberId,
      );
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const saveExpense = useCallback(
    async (bundle: ExpenseBundle, isNew: boolean) => {
      const userId = identity?.userId ?? bundle.expense.createdByUserId;
      const actorMemberId = await findMyMemberId(bundle.expense.groupId);
      await repo.upsertExpenseLocal(bundle, isNew, userId, actorMemberId);
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const deleteExpense = useCallback(
    async (expenseId: string, groupId: string) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(groupId);
      await repo.softDeleteExpenseLocal(expenseId, userId, actorMemberId);
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const saveSettlement = useCallback(
    async (settlement: SettlementRecord, isNew: boolean) => {
      const userId = identity?.userId ?? settlement.createdByUserId;
      const actorMemberId = await findMyMemberId(settlement.groupId);
      await repo.upsertSettlementLocal(settlement, isNew, userId, actorMemberId);
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const deleteSettlement = useCallback(
    async (settlementId: string, groupId: string) => {
      const userId = identity?.userId ?? generateUuid();
      const actorMemberId = await findMyMemberId(groupId);
      await repo.softDeleteSettlementLocal(settlementId, userId, actorMemberId);
      await loadLocalSnapshot(identity?.userId ?? null);
      void syncEngine.syncAll(false);
    },
    [findMyMemberId, identity?.userId, loadLocalSnapshot, repo, syncEngine],
  );

  const previewInviteToken = useCallback(
    async (rawToken: string): Promise<InvitePreviewResult | null> => {
      if (!isSupabaseConfigured()) {
        throw new Error(
          'Remote Supabase project is not configured. Configure EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to join shared groups.',
        );
      }

      const guest = await ensureGuestSession(repo);
      setIdentity(guest.identity);
      const readyRemote = await gateway.isReady();
      if (!readyRemote) {
        throw new Error(
          'Unable to start a guest cloud session. Check internet access and make sure Anonymous Sign-Ins are enabled.',
        );
      }

      const preview = await gateway.previewGroupInvite(rawToken);
      if (preview?.alreadyMember) {
        await syncEngine.pullGroup(preview.group.id);
        await loadLocalSnapshot(guest.identity.userId);
        await syncEngine.refreshRealtimeSubscription();
      }
      return preview;
    },
    [gateway, loadLocalSnapshot, repo, syncEngine],
  );

  const joinGroupByToken = useCallback(
    async (rawToken: string, displayName: string, claimMemberId?: string) => {
      if (!isSupabaseConfigured()) {
        throw new Error(
          'Remote Supabase project is not configured. Configure EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to join shared groups.',
        );
      }

      const guest = await ensureGuestSession(repo);
      setIdentity(guest.identity);
      const readyRemote = await gateway.isReady();
      if (!readyRemote) {
        throw new Error(
          'Unable to start a guest cloud session. Check internet access and make sure Anonymous Sign-Ins are enabled.',
        );
      }

      const cleanName = claimMemberId
        ? displayName.trim()
        : displayName.trim() || preferences.displayName.trim() || 'Guest';
      if (!preferences.displayName && cleanName && cleanName !== 'Guest') {
        await persistPrefs({ ...preferences, displayName: cleanName });
      }

      const memberId = generateUuid();
      const joined = await gateway.joinGroupByInvite(
        rawToken,
        cleanName,
        memberId,
        claimMemberId,
      );
      if (!preferences.displayName && joined.member.displayName !== 'Guest') {
        await persistPrefs({ ...preferences, displayName: joined.member.displayName });
      }
      await repo.applyRemoteJoinedGroup(joined.group, joined.member);
      await syncEngine.pullGroup(joined.group.id);
      await loadLocalSnapshot(guest.identity.userId);
      await syncEngine.refreshRealtimeSubscription();
      return joined;
    },
    [gateway, loadLocalSnapshot, persistPrefs, preferences, repo, syncEngine],
  );

  const syncNow = useCallback(async () => {
    await syncEngine.syncAll(true);
    await loadLocalSnapshot(identity?.userId ?? null);
  }, [identity?.userId, loadLocalSnapshot, syncEngine]);

  const clearConflicts = useCallback(async () => {
    await syncEngine.clearConflictNotices();
  }, [syncEngine]);

  const palette = useMemo<AppPalette>(() => {
    const resolved =
      preferences.theme === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preferences.theme;
    return resolved === 'dark' ? DarkPalette : LightPalette;
  }, [preferences.theme, systemScheme]);

  const t = useMemo(() => getTranslations(preferences.language), [preferences.language]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      repo,
      identity,
      preferences,
      palette,
      t,
      groups,
      recentActivity,
      syncState,
      subscribeDataChanges,
      supabaseConfigured: isSupabaseConfigured(),
      browserNotifStatus,
      enableBrowserNotifications,
      toast,
      showToast,
      refreshAll,
      syncNow,
      clearConflicts,
      updateDisplayName,
      setLanguage,
      setThemePreference,
      linkEmail,
      createGroup,
      updateGroup,
      deleteGroup,
      rotateInvite,
      revokeInvites,
      addMember,
      updateMember,
      removeMember,
      saveExpense,
      deleteExpense,
      saveSettlement,
      deleteSettlement,
      previewInviteToken,
      joinGroupByToken,
    }),
    [
      ready,
      repo,
      identity,
      preferences,
      palette,
      t,
      groups,
      recentActivity,
      syncState,
      subscribeDataChanges,
      browserNotifStatus,
      enableBrowserNotifications,
      toast,
      showToast,
      refreshAll,
      syncNow,
      clearConflicts,
      updateDisplayName,
      setLanguage,
      setThemePreference,
      linkEmail,
      createGroup,
      updateGroup,
      deleteGroup,
      rotateInvite,
      revokeInvites,
      addMember,
      updateMember,
      removeMember,
      saveExpense,
      deleteExpense,
      saveSettlement,
      deleteSettlement,
      previewInviteToken,
      joinGroupByToken,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
