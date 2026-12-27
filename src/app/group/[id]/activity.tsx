import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { ActivityItemRow } from '@/components/ActivityItemRow';
import { Card, EmptyState, ScreenContainer } from '@/components/ui/Primitives';
import type { ActivityLogRecord, GroupMemberRecord } from '@/domain/types';
import { useApp } from '@/state/AppContext';

export default function GroupActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, palette, t, subscribeDataChanges, syncNow } = useApp();

  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [members, setMembers] = useState<GroupMemberRecord[]>([]);

  const loadData = useCallback(async () => {
    if (!id) return;
    const [a, m] = await Promise.all([
      repo.listActivityLogs(id, 150),
      repo.listMembers(id, true),
    ]);
    setLogs(a);
    setMembers(m);
  }, [id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  useEffect(() => {
    return subscribeDataChanges(() => {
      void loadData();
    });
  }, [subscribeDataChanges, loadData]);

  return (
    <ScreenContainer
      palette={palette}
      onRefresh={async () => {
        await syncNow();
        await loadData();
      }}>
      {logs.length === 0 ? (
        <EmptyState
          palette={palette}
          icon="time-outline"
          title={t.activity.groupTitle}
          subtitle={t.activity.empty}
        />
      ) : (
        <Card palette={palette}>
          <View>
            {logs.map((log) => (
              <ActivityItemRow key={log.id} log={log} members={members} />
            ))}
          </View>
        </Card>
      )}
    </ScreenContainer>
  );
}
