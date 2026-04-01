import * as React from 'react';
import {
  Settings,
  BookMarked,
  Mic,
  Brain,
  Shield,
  Bell,
  Download,
  Sparkles,
  Heart,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { CoachSettings, CoachingTone, BibleTranslation } from '@/types/coach';
import { getSettings, upsertSettings, getSessions, getMemories, getActionItems } from '@/lib/supabase/db';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { captureError } from '@/lib/monitoring';

const DEFAULT_SETTINGS: CoachSettings = {
  user_id: '',
  coaching_tone: 'balanced',
  scripture_translation: 'KJV',
  memory_retention_days: 365,
  auto_extract_actions: true,
  pastoral_mode: true,
  pentecostal_guidance: true,
  transcription_language: 'en-US',
  daily_briefing_time: '06:00',
  prayer_reminder_enabled: true,
  updated_at: new Date().toISOString(),
};

export function SettingsTab() {
  const { user } = useAuth();
  const [settings, setSettings] = React.useState<CoachSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

  React.useEffect(() => {
    if (!user) return;
    getSettings().then(data => {
      if (data) setSettings({ ...DEFAULT_SETTINGS, ...data, user_id: user.id });
      else setSettings({ ...DEFAULT_SETTINGS, user_id: user.id });
    });
  }, [user]);

  const updateSetting = <K extends keyof CoachSettings>(key: K, value: CoachSettings[K]) => {
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    setSaving(true);
    upsertSettings(updated).then(ok => {
      setSaving(false);
      if (!ok) toast.error('Failed to save setting', { description: 'Please try again.' });
    });
  };

  // ── Real export ──────────────────────────────────────────────────────────

  const handleExport = async () => {
    if (!user) {
      toast.error('Not signed in');
      return;
    }
    setExporting(true);
    const toastId = toast.loading('Preparing export…');
    try {
      const [sessions, memories, actionItems] = await Promise.all([
        getSessions(),
        getMemories(),
        getActionItems(),
      ]);

      const exportPayload = {
        exportedAt: new Date().toISOString(),
        userId: user.id,
        sessions: sessions.map(s => ({
          id: s.id,
          title: s.title,
          session_date: s.session_date,
          summary: s.summary,
          mood: s.mood,
          life_areas: s.life_areas,
          raw_transcript: s.raw_transcript,
          cleaned_transcript: s.cleaned_transcript,
          action_status: s.action_status,
          created_at: s.created_at,
        })),
        memories: memories.map(m => ({
          id: m.id,
          memory_type: m.memory_type,
          title: m.title,
          summary: m.summary,
          confidence: m.confidence,
          occurrence_count: m.occurrence_count,
          is_pinned: m.is_pinned,
          first_seen_at: m.first_seen_at,
          last_seen_at: m.last_seen_at,
        })),
        actionItems: actionItems.map(a => ({
          id: a.id,
          title: a.title,
          action_type: a.action_type,
          priority: a.priority,
          status: a.status,
          category: a.category,
          due_date: a.due_date,
          created_at: a.created_at,
        })),
      };

      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vanto-coach-export-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);

      toast.success('Export ready', {
        id: toastId,
        description: `${sessions.length} entries, ${memories.length} memories, ${actionItems.length} actions exported.`,
      });
    } catch (err) {
      captureError(err, { context: 'settings:export', userId: user.id });
      toast.error('Export failed', {
        id: toastId,
        description: 'Could not prepare your data. Please try again.',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="pb-24 md:pb-8">
      {/* Header */}
      <div className="bg-card border-b">
        <div className="container max-w-4xl mx-auto px-4 py-6">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
              <Settings className="h-6 w-6 text-primary" />
              Settings
            </h1>
            {saving && (
              <span className="text-xs text-muted-foreground animate-pulse">Saving…</span>
            )}
          </div>
          <p className="text-muted-foreground mt-1">
            Customize your coaching experience and manage your data.
          </p>
        </div>
      </div>

      <div className="container max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Coaching Preferences */}
        <Card className="card-premium">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[hsl(var(--spiritual))]" />
              <CardTitle className="text-base">Coaching Preferences</CardTitle>
            </div>
            <CardDescription>Adjust how your AI coach interacts with you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label>Coaching Tone</Label>
                <p className="text-sm text-muted-foreground">How direct should coaching feedback be?</p>
              </div>
              <Select
                value={settings.coaching_tone}
                onValueChange={(v) => updateSetting('coaching_tone', v as CoachingTone)}
              >
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="gentle">Gentle</SelectItem>
                  <SelectItem value="balanced">Balanced</SelectItem>
                  <SelectItem value="direct">Direct</SelectItem>
                  <SelectItem value="challenging">Challenging</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label>Pastoral Mode</Label>
                <p className="text-sm text-muted-foreground">Include pastoral care language and deeper spiritual support.</p>
              </div>
              <Switch
                checked={settings.pastoral_mode}
                onCheckedChange={(checked) => updateSetting('pastoral_mode', checked)}
              />
            </div>

            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label>Pentecostal/Charismatic Guidance</Label>
                <p className="text-sm text-muted-foreground">Include Spirit-led language, faith declarations, and charismatic perspective.</p>
              </div>
              <Switch
                checked={settings.pentecostal_guidance}
                onCheckedChange={(checked) => updateSetting('pentecostal_guidance', checked)}
              />
            </div>

            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label>Auto-Extract Actions</Label>
                <p className="text-sm text-muted-foreground">Automatically extract tasks and reminders from journal entries.</p>
              </div>
              <Switch
                checked={settings.auto_extract_actions}
                onCheckedChange={(checked) => updateSetting('auto_extract_actions', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Scripture Settings */}
        <Card className="card-premium">
          <CardHeader>
            <div className="flex items-center gap-2">
              <BookMarked className="h-5 w-5 text-accent" />
              <CardTitle className="text-base">Scripture Settings</CardTitle>
            </div>
            <CardDescription>Customize your Bible reading experience.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label>Bible Translation</Label>
                <p className="text-sm text-muted-foreground">Default translation for scripture references.</p>
              </div>
              <Select
                value={settings.scripture_translation}
                onValueChange={(v) => updateSetting('scripture_translation', v as BibleTranslation)}
              >
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="KJV">KJV</SelectItem>
                  <SelectItem value="NKJV">NKJV</SelectItem>
                  <SelectItem value="NIV">NIV</SelectItem>
                  <SelectItem value="ESV">ESV</SelectItem>
                  <SelectItem value="NLT">NLT</SelectItem>
                  <SelectItem value="AMP">Amplified</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Voice & Transcription */}
        <Card className="card-premium">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Mic className="h-5 w-5 text-primary" />
              <CardTitle className="text-base">Voice & Transcription</CardTitle>
            </div>
            <CardDescription>Configure voice recording and speech-to-text settings.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label>Transcription Language</Label>
                <p className="text-sm text-muted-foreground">Primary language for speech recognition.</p>
              </div>
              <Select
                value={settings.transcription_language}
                onValueChange={(v) => updateSetting('transcription_language', v)}
              >
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="en-US">English (US)</SelectItem>
                  <SelectItem value="en-GB">English (UK)</SelectItem>
                  <SelectItem value="en-ZA">English (SA)</SelectItem>
                  <SelectItem value="af-ZA">Afrikaans</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Memory & Privacy */}
        <Card className="card-premium">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-[hsl(var(--spiritual))]" />
              <CardTitle className="text-base">Memory & Privacy</CardTitle>
            </div>
            <CardDescription>Control how your data is stored and used.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <Label>Memory Retention</Label>
                  <p className="text-sm text-muted-foreground">
                    How long to keep pattern memories ({settings.memory_retention_days} days)
                  </p>
                </div>
                <Slider
                  value={[settings.memory_retention_days]}
                  onValueChange={([value]) => updateSetting('memory_retention_days', value)}
                  min={30}
                  max={730}
                  step={30}
                  className="w-40"
                />
              </div>
            </div>

            <Separator />

            <div className="p-4 rounded-lg bg-muted/50 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                <span className="font-medium text-sm">Your data is protected</span>
              </div>
              <ul className="text-sm text-muted-foreground space-y-1.5">
                <li>• Audio files are stored securely in private storage</li>
                <li>• All transcripts are encrypted at rest</li>
                <li>• AI processing happens with privacy-first architecture</li>
                <li>• You can export or delete all data at any time</li>
              </ul>
            </div>
          </CardContent>
        </Card>

        {/* Notifications */}
        <Card className="card-premium">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-warning" />
              <CardTitle className="text-base">Notifications</CardTitle>
            </div>
            <CardDescription>Configure alerts and reminders.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label>Daily Briefing Time</Label>
                <p className="text-sm text-muted-foreground">When to receive your morning coaching briefing.</p>
              </div>
              <Select
                value={settings.daily_briefing_time || 'none'}
                onValueChange={(v) => updateSetting('daily_briefing_time', v === 'none' ? null : v)}
              >
                <SelectTrigger className="w-40"><SelectValue placeholder="Select time" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Disabled</SelectItem>
                  <SelectItem value="05:00">5:00 AM</SelectItem>
                  <SelectItem value="06:00">6:00 AM</SelectItem>
                  <SelectItem value="07:00">7:00 AM</SelectItem>
                  <SelectItem value="08:00">8:00 AM</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label>Prayer Reminders</Label>
                <p className="text-sm text-muted-foreground">Gentle reminders for prayer times.</p>
              </div>
              <Switch
                checked={settings.prayer_reminder_enabled}
                onCheckedChange={(checked) => updateSetting('prayer_reminder_enabled', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Data Management */}
        <Card className="card-premium">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Download className="h-5 w-5 text-primary" />
              <CardTitle className="text-base">Data Management</CardTitle>
            </div>
            <CardDescription>Export or manage your data.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {/* Real export */}
              <Button
                variant="outline"
                className="gap-2"
                onClick={handleExport}
                disabled={exporting}
              >
                <Download className="h-4 w-4" />
                {exporting ? 'Exporting…' : 'Export All Data'}
              </Button>

            </div>

          </CardContent>
        </Card>
        {/* About */}
        <Card className="card-premium bg-muted/30">
          <CardContent className="p-6 text-center">
            <Sparkles className="h-10 w-10 mx-auto text-primary mb-4" />
            <h3 className="font-semibold mb-1">Vanto Coach</h3>
            <p className="text-sm text-muted-foreground mb-4">Executive Christian Life Coach</p>
            <p className="text-xs text-muted-foreground">Version 1.0.0 • Powered by VantoOS</p>
            <Separator className="my-4" />
            <p className="text-xs text-muted-foreground">
              This is coaching and spiritual guidance, not emergency or medical care.
              For urgent concerns, please consult appropriate professionals.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
