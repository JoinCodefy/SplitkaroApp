import { describe, expect, it } from 'vitest';
import { DexieRepository } from '@/db/dexie/DexieRepository';
import { createBackupDocument, inspectBackupJson } from '@/services/backup/backupService';
import { generateInviteTokenPair, generateUuid } from '@/utils/crypto';

describe('Backup & Restore with Schema Versioning, Checksum & Duplicate Protection', () => {
  it('exports valid checksummed JSON, detects tampering, and never overwrites equal or newer local records', async () => {
    const repoA = new DexieRepository(`backup_a_${generateUuid()}`);
    const repoB = new DexieRepository(`backup_b_${generateUuid()}`);
    await repoA.init();
    await repoB.init();

    const userId = generateUuid();
    const groupId = generateUuid();
    const ownerMemberId = generateUuid();
    const pair = await generateInviteTokenPair();

    await repoA.createGroupOfflineFirst({
      groupId,
      name: 'Goa Trip',
      type: 'trip',
      currency: 'INR',
      ownerUserId: userId,
      ownerMemberId,
      ownerDisplayName: 'Meera',
      allowMemberEditAll: true,
      inviteId: generateUuid(),
      inviteTokenHash: pair.tokenHash,
      inviteRawTokenLocal: pair.rawToken,
      inviteCodeHint: pair.codeHint,
      inviteExpiresAt: '2027-01-31T00:00:00.000Z',
      initialFriendNames: [],
    });

    const doc = await createBackupDocument(repoA);
    expect(doc.schemaVersion).toBe(1);
    expect(doc.checksumSha256).toMatch(/^[a-f0-9]{64}$/);

    const json = JSON.stringify(doc);

    // 1. Tamper detection
    const tampered = json.replace('Goa Trip', 'Hacked Trip');
    const tamperedCheck = await inspectBackupJson(repoB, tampered);
    expect(tamperedCheck.ok).toBe(false);

    // 2. Clean restore into empty repoB
    const check1 = await inspectBackupJson(repoB, json);
    expect(check1.ok).toBe(true);
    if (!check1.ok) return;
    expect(check1.inspection.summary.newCount).toBe(2); // 1 group + 1 member
    await repoB.applyBackupImport(check1.inspection.plan);
    expect(await repoB.listGroups()).toHaveLength(1);

    // 3. Re-importing same backup detects duplicates and skips them safely
    const checkDup = await inspectBackupJson(repoB, json);
    expect(checkDup.ok).toBe(true);
    if (!checkDup.ok) return;
    expect(checkDup.inspection.summary.newCount).toBe(0);
    expect(checkDup.inspection.summary.skippedCount).toBe(2);

    // 4. Updating local group to revision 2 prevents older revision 1 backup from overwriting it!
    const currentB = (await repoB.getGroup(groupId))!;
    await repoB.saveGroupUpdate({ ...currentB, name: 'Goa Trip (Newer Local)' }, userId, ownerMemberId);

    const checkOlder = await inspectBackupJson(repoB, json);
    expect(checkOlder.ok).toBe(true);
    if (!checkOlder.ok) return;
    expect(checkOlder.inspection.summary.updateOlderCount).toBe(0);
    await repoB.applyBackupImport(checkOlder.inspection.plan);
    expect((await repoB.getGroup(groupId))?.name).toBe('Goa Trip (Newer Local)');
  });
});
