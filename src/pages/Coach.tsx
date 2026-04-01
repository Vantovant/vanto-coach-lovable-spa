import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CoachLayout } from '@/components/layout/CoachLayout';
import { TodayTab } from '@/components/tabs/TodayTab';
import { DiaryTab } from '@/components/tabs/DiaryTab';
import { MemoryTab } from '@/components/tabs/MemoryTab';
import { ActionPlansTab } from '@/components/tabs/ActionPlansTab';
import { ScriptureTab } from '@/components/tabs/ScriptureTab';
import { InsightsTab } from '@/components/tabs/InsightsTab';
import { SettingsTab } from '@/components/tabs/SettingsTab';
import type { CoachTab } from '@/types/coach';
import { AuthGate } from '@/components/auth/AuthGate';
import { trackBetaEvent } from '@/lib/supabase/analytics';

function CoachContent() {
  const [searchParams] = useSearchParams();
  const tab = (searchParams.get('tab') as CoachTab) || 'today';

  useEffect(() => {
    trackBetaEvent({ eventName: 'tab_view', route: '/coach', tabName: tab });
  }, [tab]);

  return (
    <>
      {tab === 'today' && <TodayTab />}
      {tab === 'diary' && <DiaryTab />}
      {tab === 'memory' && <MemoryTab />}
      {tab === 'action-plans' && <ActionPlansTab />}
      {tab === 'scripture' && <ScriptureTab />}
      {tab === 'insights' && <InsightsTab />}
      {tab === 'settings' && <SettingsTab />}
    </>
  );
}

export default function CoachPage() {
  return (
    <AuthGate>
      <CoachLayout>
        <CoachContent />
      </CoachLayout>
    </AuthGate>
  );
}
