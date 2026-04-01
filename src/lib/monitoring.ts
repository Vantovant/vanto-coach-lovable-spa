/**
 * Centralized monitoring / error-capture layer.
 * Console-based for Vite/React SPA — no Sentry dependency.
 */

export type MonitoringSeverity = 'info' | 'warning' | 'error' | 'fatal';

export interface MonitoringContext {
  context: string;
  userId?: string | null;
  sessionId?: string | null;
  route?: string;
  [key: string]: unknown;
}

export function captureError(err: unknown, meta: MonitoringContext): void {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  reportToConsole('error', message, { ...meta, stack });
}

export function captureMessage(message: string, severity: MonitoringSeverity, meta: MonitoringContext): void {
  reportToConsole(severity, message, meta);
}

function reportToConsole(severity: MonitoringSeverity, message: string, meta: Record<string, unknown>): void {
  const payload = { severity, message, timestamp: new Date().toISOString(), app: 'vanto-coach', ...meta };

  if (severity === 'error' || severity === 'fatal') {
    console.error('[vanto-monitor]', payload);
  } else if (severity === 'warning') {
    console.warn('[vanto-monitor]', payload);
  } else {
    console.info('[vanto-monitor]', payload);
  }
}
