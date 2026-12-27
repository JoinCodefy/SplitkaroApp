import React from 'react';
import { View } from 'react-native';
import { ActivityItemRow } from '@/components/ActivityItemRow';
import { Card, EmptyState, ScreenContainer } from '@/components/ui/Primitives';
import { useApp } from '@/state/AppContext';

export default function GlobalActivityScreen() {
  const { palette, t, recentActivity, groups, syncNow } = useApp();

  const memberPool = groups.flatMap((g) => g.members);
  const groupNameMap = new Map(groups.map((g) => [g.group.id, g.group.name]));

  return (
    <ScreenContainer palette={palette} inTab onRefresh={syncNow}>
      {recentActivity.length === 0 ? (
        <EmptyState
          palette={palette}
          icon="time-outline"
          title={t.activity.title}
          subtitle={t.activity.empty}
        />
      ) : (
        <Card palette={palette}>
          <View>
            {recentActivity.map((log) => (
              <ActivityItemRow
                key={log.id}
                log={log}
                members={memberPool}
                groupName={groupNameMap.get(log.groupId)}
              />
            ))}
          </View>
        </Card>
      )}
    </ScreenContainer>
  );
}
