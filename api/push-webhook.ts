import { createClient } from '@supabase/supabase-js';
import webpush, { type PushSubscription } from 'web-push';

interface WebhookReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface WebhookRes {
  status: (code: number) => { json: (body: unknown) => void };
}

interface ActivityRecordPayload {
  id: string;
  group_id: string;
  actor_user_id: string;
  actor_member_id: string | null;
  action: string;
  payload?: Record<string, unknown>;
}

const NOTIFY_ACTIONS = new Set([
  'expense_created',
  'expense_updated',
  'expense_deleted',
  'settlement_recorded',
  'settlement_deleted',
  'member_joined',
  'member_added',
  'group_deleted',
]);

function formatMinorInrFallback(amountMinor: number, currency: string): string {
  const divisor = currency === 'JPY' ? 1 : 100;
  const val = amountMinor / divisor;
  const formatted = Number.isInteger(val) ? String(val) : val.toFixed(2);
  if (currency === 'INR') return `₹${formatted}`;
  return `${currency} ${formatted}`;
}

function buildNotificationMessage(
  action: string,
  actorName: string,
  groupName: string,
  groupCurrency: string,
  payload: Record<string, unknown>,
): { title: string; body: string } {
  const cur = typeof payload.currency === 'string' ? payload.currency : groupCurrency;
  const amtMinor = typeof payload.amount_minor === 'number' ? payload.amount_minor : null;
  const amt = amtMinor !== null ? formatMinorInrFallback(amtMinor, cur) : '';
  const desc = typeof payload.description === 'string' ? payload.description : 'Expense';
  const memberName = typeof payload.display_name === 'string' ? payload.display_name : 'Member';

  switch (action) {
    case 'expense_created':
      return {
        title: groupName,
        body: `${actorName} added "${desc}" (${amt})`,
      };
    case 'expense_updated':
      return {
        title: groupName,
        body: `${actorName} updated "${desc}" (${amt})`,
      };
    case 'expense_deleted':
      return {
        title: groupName,
        body: `${actorName} deleted "${desc}" (${amt})`,
      };
    case 'settlement_recorded':
      return {
        title: groupName,
        body: `${actorName} recorded a settlement of ${amt}`,
      };
    case 'settlement_deleted':
      return {
        title: groupName,
        body: `${actorName} removed a settlement of ${amt}`,
      };
    case 'member_joined':
      return {
        title: groupName,
        body: `${memberName} joined the group`,
      };
    case 'member_added':
      return {
        title: groupName,
        body: `${actorName} added ${memberName}`,
      };
    case 'group_deleted':
      return {
        title: typeof payload.name === 'string' ? payload.name : groupName,
        body: `${actorName} deleted this group`,
      };
    default:
      return {
        title: groupName,
        body: `${actorName} updated the group`,
      };
  }
}

export default async function handler(req: WebhookReq, res: WebhookRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const configuredSecret = process.env.PUSH_WEBHOOK_SECRET?.trim();
  if (configuredSecret) {
    const headerSecret = Array.isArray(req.headers['x-webhook-secret'])
      ? req.headers['x-webhook-secret'][0]
      : req.headers['x-webhook-secret'];
    if (headerSecret !== configuredSecret) {
      res.status(401).json({ error: 'Unauthorized webhook caller' });
      return;
    }
  }

  const supabaseUrl =
    process.env.SUPABASE_URL?.trim() || process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    res.status(503).json({
      error: 'Push dispatcher missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server.',
    });
    return;
  }

  const body =
    typeof req.body === 'string'
      ? (JSON.parse(req.body) as Record<string, unknown>)
      : ((req.body as Record<string, unknown>) ?? {});

  const record = (body.record ?? body) as Partial<ActivityRecordPayload>;
  if (!record.group_id || !record.actor_user_id || !record.action) {
    res.status(400).json({ error: 'Missing activity_logs record payload' });
    return;
  }

  if (!NOTIFY_ACTIONS.has(record.action)) {
    res.status(200).json({ ok: true, skipped: 'non_notifiable_action' });
    return;
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [groupRes, membersRes] = await Promise.all([
    admin.from('groups').select('id, name, currency').eq('id', record.group_id).maybeSingle(),
    admin
      .from('group_members')
      .select('id, user_id, display_name')
      .eq('group_id', record.group_id)
      .eq('status', 'active')
      .is('deleted_at', null),
  ]);

  const groupName = groupRes.data?.name ?? 'SplitKaro';
  const groupCurrency = groupRes.data?.currency ?? 'INR';
  const members = membersRes.data ?? [];

  const actorMember = members.find(
    (m) =>
      (record.actor_member_id && m.id === record.actor_member_id) ||
      m.user_id === record.actor_user_id,
  );
  const actorName =
    actorMember?.display_name ??
    (typeof record.payload?.display_name === 'string' ? record.payload.display_name : 'Member');

  // Exclude the user performing the update so only other linked members receive push alerts
  const recipientUserIds = Array.from(
    new Set(
      members
        .map((m) => m.user_id)
        .filter((uid): uid is string => Boolean(uid) && uid !== record.actor_user_id),
    ),
  );

  if (recipientUserIds.length === 0) {
    res.status(200).json({ ok: true, sent: 0, reason: 'no_other_linked_members' });
    return;
  }

  const { data: subs, error: subsErr } = await admin
    .from('push_subscriptions')
    .select('id, platform, expo_push_token, web_push_subscription')
    .in('user_id', recipientUserIds)
    .eq('enabled', true);

  if (subsErr) {
    res.status(500).json({ error: subsErr.message });
    return;
  }

  const subscriptions = subs ?? [];
  if (subscriptions.length === 0) {
    res.status(200).json({ ok: true, sent: 0, reason: 'no_push_subscriptions' });
    return;
  }

  const message = buildNotificationMessage(
    record.action,
    actorName,
    groupName,
    groupCurrency,
    record.payload ?? {},
  );
  const targetPath = record.action === 'group_deleted' ? '/' : `/group/${record.group_id}`;

  const expoTokens = subscriptions
    .map((s) => s.expo_push_token)
    .filter((tok): tok is string => Boolean(tok && tok.startsWith('ExponentPushToken')));

  let expoSent = 0;
  if (expoTokens.length > 0) {
    const expoMessages = expoTokens.map((to) => ({
      to,
      sound: 'default',
      title: message.title,
      body: message.body,
      channelId: 'splitkaro-updates',
      data: { groupId: record.group_id, url: targetPath },
    }));

    const expoResp = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(expoMessages),
    });
    if (expoResp.ok) {
      expoSent = expoTokens.length;
    }
  }

  const vapidPublic =
    process.env.VAPID_PUBLIC_KEY?.trim() || process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  const vapidSubject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@splitkaro.app';

  let webSent = 0;
  if (vapidPublic && vapidPrivate) {
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
    const webPayload = JSON.stringify({
      title: message.title,
      body: message.body,
      url: targetPath,
      groupId: record.group_id,
      tag: record.id ?? `splitkaro-${record.group_id}`,
    });

    const webSubs = subscriptions.filter((s) => Boolean(s.web_push_subscription));
    const staleIds: string[] = [];

    await Promise.all(
      webSubs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            sub.web_push_subscription as unknown as PushSubscription,
            webPayload,
          );
          webSent += 1;
        } catch (err: unknown) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub.id);
          }
        }
      }),
    );

    if (staleIds.length > 0) {
      await admin.from('push_subscriptions').delete().in('id', staleIds);
    }
  }

  res.status(200).json({
    ok: true,
    expoSent,
    webSent,
    recipients: recipientUserIds.length,
  });
}
