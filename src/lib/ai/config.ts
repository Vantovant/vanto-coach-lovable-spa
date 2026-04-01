// AI Service Configuration for Vite SPA
// Note: API routes from Next.js need to be replaced with Supabase Edge Functions

export const AI_CONFIG = {
  model: 'gpt-4o-mini' as const,
  temperature: {
    cleaning: 0.3,
    summary: 0.5,
    extraction: 0.2,
    coaching: 0.7,
  },
  maxTokens: {
    cleaning: 2000,
    summary: 500,
    extraction: 1500,
    coaching: 1000,
  },
  apiEndpoint: 'process-transcript',
} as const;

export interface AIProcessingRequest {
  transcript: string;
  options?: {
    generateSummary?: boolean;
    extractActions?: boolean;
    extractPrayers?: boolean;
    detectMood?: boolean;
    cleanTranscript?: boolean;
  };
}

export interface AIProcessingResponse {
  success: boolean;
  data?: ProcessedTranscriptData;
  error?: string;
  fallbackUsed?: boolean;
}

export interface ProcessedTranscriptData {
  rawTranscript: string;
  cleanedTranscript: string;
  summary: string;
  mood: string | null;
  moodConfidence: number;
  keyTopics: string[];
  actionItems: string[];
  prayerPoints: string[];
  scriptureReferences: string[];
  spiritualThemes: string[];
  coachingInsight?: string;
}

export const MOOD_SENTIMENTS: Record<string, number> = {
  grateful: 0.9,
  hopeful: 0.8,
  peaceful: 0.85,
  joyful: 0.95,
  reflective: 0.6,
  determined: 0.75,
  convicted: 0.65,
  neutral: 0.5,
  confused: 0.4,
  anxious: 0.3,
  frustrated: 0.3,
  stressed: 0.25,
  discouraged: 0.25,
  overwhelmed: 0.2,
  grieving: 0.2,
};
