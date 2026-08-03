/**
 * ble/chunking.ts
 *
 * A single CRDT report set can easily exceed the 512-byte BLE MTU ceiling
 * (see SRS FR / Design Constraints). This module splits an outgoing
 * payload into MTU-safe chunks, and reassembles incoming chunks back
 * into the original JSON payload on the receiving device.
 */

import { BLE_MTU_PAYLOAD_BYTES } from "./constants";

export interface Chunk {
  transferId: string; // unique id for this whole transfer
  index: number;       // 0-based chunk index
  total: number;        // total number of chunks in this transfer
  data: string;          // base64 or plain-text chunk payload
}

/**
 * Splits a JSON-serializable payload into an ordered array of Chunks,
 * each small enough to fit in one GATT Characteristic write.
 */
export function chunkPayload(transferId: string, payload: unknown): Chunk[] {
  const json = JSON.stringify(payload);
  // Reserve some bytes of every chunk for the JSON wrapper (transferId,
  // index, total) that gets sent alongside "data" — keep it simple by
  // budgeting conservatively rather than computing exact overhead.
  const SAFE_DATA_BYTES = BLE_MTU_PAYLOAD_BYTES - 64;

  const chunks: Chunk[] = [];
  for (let offset = 0; offset < json.length; offset += SAFE_DATA_BYTES) {
    chunks.push({
      transferId,
      index: chunks.length,
      total: -1, // patched below once we know the final count
      data: json.slice(offset, offset + SAFE_DATA_BYTES),
    });
  }
  const total = chunks.length;
  return chunks.map((c) => ({ ...c, total }));
}

/**
 * Accumulates incoming chunks (which may arrive out of order over BLE)
 * and returns the reassembled payload once all chunks for a transferId
 * have been received. Returns null while still waiting for more chunks.
 */
export class ChunkReassembler {
  private buffers = new Map<string, Map<number, string>>();

  addChunk<T = unknown>(chunk: Chunk): T | null {
    if (!this.buffers.has(chunk.transferId)) {
      this.buffers.set(chunk.transferId, new Map());
    }
    const buffer = this.buffers.get(chunk.transferId)!;
    buffer.set(chunk.index, chunk.data);

    if (buffer.size < chunk.total) {
      return null; // still waiting for more chunks
    }

    // All chunks received — reassemble in order and clean up.
    const ordered: string[] = [];
    for (let i = 0; i < chunk.total; i++) {
      const part = buffer.get(i);
      if (part === undefined) return null; // shouldn't happen, guard anyway
      ordered.push(part);
    }
    this.buffers.delete(chunk.transferId);

    try {
      return JSON.parse(ordered.join("")) as T;
    } catch (err) {
      console.warn("ChunkReassembler: failed to parse reassembled payload", err);
      return null;
    }
  }

  /** Call periodically to drop stale, never-completed transfers. */
  clearStale(maxAgeMs = 5 * 60_000) {
    // In a production implementation, track a lastSeen timestamp per
    // transferId and evict entries older than maxAgeMs here.
  }
}
