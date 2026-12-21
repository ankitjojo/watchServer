import type { AlertMode } from '../constants/alertMode.js';
import type { AlertType } from '../constants/alertType.js';

export const ALERT_MODE_LABEL: Record<AlertMode, string> = {
  ONCE_WITH_RECOVERY: 'Once + recovery',
  EVERY_CHECK: 'Every check',
  REPEAT_EVERY: 'Repeat every N',
};

/** What people see for an alert type (dashboard and email subjects). Stored types keep their names. */
export const ALERT_TYPE_LABEL: Record<AlertType, string> = {
  WEBHOOK_STALE: 'Stale',
  WEBHOOK_NO_DATA: 'No data',
  ENDPOINT_DOWN: 'Down',
  RECOVERED: 'Recovered',
  MONITOR_ERROR: 'Error',
  TEST: 'Test',
};
