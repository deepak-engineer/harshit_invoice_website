import NetInfo from '@react-native-community/netinfo';
import {
  CheckInSchema,
  CheckOutSchema,
  CreateExpenseSchema,
  CronsApiError,
  LocationBatchSchema,
  type LocationBatchPayload,
} from '@crons/shared';
import * as Crypto from 'expo-crypto';
import { apiClient } from '../api/client';
import {
  enqueueOutboxItem,
  getDb,
  listDueOutboxItems,
  markOutboxPermanentFailure,
  markOutboxRetry,
  markOutboxSynced,
  type LocationBufferRow,
  type OutboxRecord,
} from '../storage/database';

let activeFlush: Promise<FlushResult> | null = null;

export interface FlushResult {
  synced: number;
  failedPermanent: number;
  retrying: number;
  offline: boolean;
}

const MAX_ATTEMPTS = 8;

function computeBackoffMs(attempts: number): number {
  const delay = 5_000 * Math.pow(2, Math.min(attempts, 8));
  return Math.min(15 * 60_000, delay);
}

/**
 * Package buffered location pings (max 50 per batch) into atomic outbox batches.
 */
export function packageLocationBufferIntoOutbox(): number {
  const db = getDb();
  let created = 0;

  while (true) {
    const rows = db.getAllSync<LocationBufferRow>(
      `SELECT * FROM location_buffer ORDER BY id ASC LIMIT 50`
    );
    const firstRow = rows[0];
    if (!firstRow) {
      break;
    }

    const batchUuid = Crypto.randomUUID();
    const firstCaptured = firstRow.captured_at;
    const payload: LocationBatchPayload = {
      points: rows.map((r) => ({
        lat: r.lat,
        lng: r.lng,
        accuracy_m: r.accuracy_m,
        speed: r.speed ?? null,
        is_mock: r.is_mock === 1,
        captured_at: r.captured_at,
        client_uuid: r.client_uuid,
      })),
    };

    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(',');
    db.withTransactionSync(() => {
      enqueueOutboxItem('LOCATION_BATCH', batchUuid, firstCaptured, payload);
      db.runSync(`DELETE FROM location_buffer WHERE id IN (${placeholders})`, ids);
    });
    created += 1;

    if (rows.length < 50) {
      break;
    }
  }

  return created;
}

async function dispatchOutboxItem(item: OutboxRecord): Promise<void> {
  const raw: unknown = JSON.parse(item.payload_json);
  const opts = { idempotencyKey: item.client_uuid };

  switch (item.kind) {
    case 'CHECK_IN':
      await apiClient.checkInAttendance(CheckInSchema.parse(raw), opts);
      return;
    case 'CHECK_OUT':
      await apiClient.checkOutAttendance(CheckOutSchema.parse(raw), opts);
      return;
    case 'LOCATION_BATCH':
      await apiClient.submitLocationBatch(LocationBatchSchema.parse(raw), opts);
      return;
    case 'EXPENSE_CREATE':
      await apiClient.createMyExpense(CreateExpenseSchema.parse(raw), opts);
      return;
  }
}

async function runFlush(): Promise<FlushResult> {
  const netState = await NetInfo.fetch();
  if (netState.isConnected === false) {
    return { synced: 0, failedPermanent: 0, retrying: 0, offline: true };
  }

  packageLocationBufferIntoOutbox();
  const items = listDueOutboxItems(Date.now());

  let synced = 0;
  let failedPermanent = 0;
  let retrying = 0;

  for (const item of items) {
    try {
      await dispatchOutboxItem(item);
      markOutboxSynced(item.id);
      synced += 1;
    } catch (err) {
      if (err instanceof CronsApiError) {
        const nonRetryableClient =
          err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 408 && err.status !== 429;
        if (nonRetryableClient) {
          markOutboxPermanentFailure(item.id, `${err.code}: ${err.message}`);
          failedPermanent += 1;
          continue;
        }
      }

      const nextAttempts = item.attempts + 1;
      const errMsg = err instanceof Error ? err.message : 'Network error';
      if (nextAttempts >= MAX_ATTEMPTS) {
        markOutboxPermanentFailure(item.id, errMsg);
        failedPermanent += 1;
      } else {
        markOutboxRetry(item.id, nextAttempts, Date.now() + computeBackoffMs(nextAttempts), errMsg);
        retrying += 1;
      }
    }
  }

  return { synced, failedPermanent, retrying, offline: false };
}

export async function flushOutbox(): Promise<FlushResult> {
  if (!activeFlush) {
    activeFlush = runFlush().finally(() => {
      activeFlush = null;
    });
  }
  return activeFlush;
}
