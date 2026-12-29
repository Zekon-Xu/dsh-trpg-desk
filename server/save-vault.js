/**
 * Game-Grade Multi-Slot Cloud Save Vault & Parallel-Timeline Branching Store (`server/save-vault.js`, v2.3.0)
 *
 * Zero external dependencies — atomic JSON persistence inside `DATA_DIR/vault/<slotId>.json` + `index.json`.
 * Supports unlimited full saves per campaign, `auto-sync` snapshots, `manual-save` checkpoints,
 * `parallel-branch` timelines (`parentSlotId` lineage), and safe `overwrite` (auto-creating `pre-overwrite-backup`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomInt, randomUUID } from 'node:crypto';

function nowIso() {
  return new Date().toISOString();
}

function cleanStr(val, maxLen = 120) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function atomicWriteJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${randomInt(1000, 9999)}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
  try {
    fs.renameSync(tmp, filePath);
  } catch {
    fs.copyFileSync(tmp, filePath);
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

const VALID_SLOT_KINDS = new Set([
  'auto-sync',
  'manual-save',
  'parallel-branch',
  'pre-overwrite-backup',
]);

export class SaveVaultStore {
  constructor(dataDir) {
    this.dataDir = path.resolve(dataDir || './data');
    this.vaultDir = path.join(this.dataDir, 'vault');
    this.indexPath = path.join(this.vaultDir, 'index.json');
    this.slots = new Map(); // slotId -> meta
    this._ensureDirs();
    this._loadIndex();
  }

  _ensureDirs() {
    fs.mkdirSync(this.vaultDir, { recursive: true });
  }

  _slotPath(slotId) {
    return path.join(this.vaultDir, `${slotId}.json`);
  }

  _validateSlotId(slotId) {
    const clean = cleanStr(slotId, 100);
    if (!clean || !/^[A-Za-z0-9_-]{4,100}$/.test(clean)) {
      throw httpError(400, 'INVALID_SLOT_ID', '非法的云端存档槽位 ID。');
    }
    return clean;
  }

  _loadIndex() {
    this.slots.clear();
    if (fs.existsSync(this.indexPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.indexPath, 'utf8'));
        const list = Array.isArray(parsed?.slots) ? parsed.slots : (Array.isArray(parsed) ? parsed : []);
        for (const meta of list) {
          if (meta && typeof meta.slotId === 'string' && fs.existsSync(this._slotPath(meta.slotId))) {
            this.slots.set(meta.slotId, meta);
          }
        }
        return;
      } catch {
        // Fallback to scanning directory
      }
    }
    try {
      for (const file of fs.readdirSync(this.vaultDir)) {
        if (!file.endsWith('.json') || file === 'index.json') continue;
        const full = path.join(this.vaultDir, file);
        try {
          const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
          if (parsed && parsed.slot && parsed.slot.slotId) {
            this.slots.set(parsed.slot.slotId, parsed.slot);
          }
        } catch { /* skip corrupt */ }
      }
      this._persistIndex();
    } catch { /* ignore */ }
  }

  _persistIndex() {
    const sorted = this.listSlots();
    atomicWriteJson(this.indexPath, {
      version: 1,
      updatedAt: nowIso(),
      slots: sorted,
    });
  }

  listSlots(filter = {}) {
    const wantCampaignId = cleanStr(filter.campaignId || '', 100);
    const wantKind = cleanStr(filter.slotKind || '', 40);
    return Array.from(this.slots.values())
      .filter((m) => (!wantCampaignId || m.campaignId === wantCampaignId) && (!wantKind || m.slotKind === wantKind))
      .sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
  }

  _buildSlotId(campaignId, kindPrefix = 'slot') {
    const safeCid = (cleanStr(campaignId, 24) || 'camp').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 18) || 'camp';
    const stamp = Date.now().toString(36);
    const rand = randomUUID().replace(/-/g, '').slice(0, 6);
    return `${safeCid}-${kindPrefix}-${stamp}-${rand}`;
  }

  saveSlot(input = {}) {
    const state = input.state;
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      throw httpError(400, 'INVALID_VAULT_STATE', '保存云端存档槽位必须提供合法的完整存档对象 state。');
    }

    const mode = cleanStr(input.mode || 'snapshot', 20).toLowerCase();
    const campaignId = cleanStr(input.campaignId || state.campaign?.id || '', 100) || `camp-${randomUUID().slice(0, 8)}`;
    const title = cleanStr(input.title || state.campaign?.title || '', 100) || '未命名跑团';
    const episode = cleanStr(input.episode || state.campaign?.episode || '', 100);
    const sceneTitle = cleanStr(input.sceneTitle || state.scene?.title || '', 100);
    const revision = Number.isFinite(Number(input.revision ?? state.revision))
      ? Math.trunc(Number(input.revision ?? state.revision))
      : 1;
    const sourceDevice = cleanStr(input.sourceDevice || input.deviceKind || 'web', 60) || 'web';
    const parentSlotId = cleanStr(
      input.parentSlotId || state.syncMeta?.branchedFromSlotId || '',
      100,
    ) || null;

    let slotKind = cleanStr(input.slotKind || '', 40);
    if (!VALID_SLOT_KINDS.has(slotKind)) {
      slotKind = mode === 'branch' ? 'parallel-branch' : 'manual-save';
    }
    if (mode === 'branch') slotKind = 'parallel-branch';

    let branchName = cleanStr(input.branchName || '', 80);
    if (!branchName) {
      if (slotKind === 'parallel-branch') {
        branchName = `平行时空 · ${sceneTitle || `rev ${revision}`}`;
      } else if (slotKind === 'auto-sync') {
        branchName = '主时间线（自动同步）';
      } else {
        branchName = '主时间线';
      }
    }

    const label = cleanStr(input.label || '', 120)
      || (slotKind === 'parallel-branch'
        ? `🌿 ${branchName}`
        : (sceneTitle ? `${sceneTitle} (rev ${revision})` : `存档快照 rev ${revision}`));

    let backupSlot = null;
    let slotId;

    if (mode === 'overwrite' && input.targetSlotId) {
      const targetId = this._validateSlotId(input.targetSlotId);
      if (this.slots.has(targetId)) {
        const existing = this.getSlot(targetId);
        const backupId = this._buildSlotId(existing.slot.campaignId, 'bak');
        const backupMeta = {
          ...existing.slot,
          slotId: backupId,
          slotKind: 'pre-overwrite-backup',
          parentSlotId: targetId,
          label: `覆盖前备份 · ${existing.slot.label}`,
          savedAt: nowIso(),
        };
        const bakPayload = { slot: backupMeta, state: existing.state };
        atomicWriteJson(this._slotPath(backupId), bakPayload);
        backupMeta.sizeBytes = fs.statSync(this._slotPath(backupId)).size;
        this.slots.set(backupId, backupMeta);
        backupSlot = backupMeta;
      }
      slotId = targetId;
    } else {
      const prefix = slotKind === 'parallel-branch' ? 'br' : (slotKind === 'auto-sync' ? 'auto' : 'save');
      slotId = this._buildSlotId(campaignId, prefix);
    }

    const savedAt = nowIso();
    const clonedState = structuredClone(state);
    clonedState.syncMeta = {
      ...(clonedState.syncMeta && typeof clonedState.syncMeta === 'object' ? clonedState.syncMeta : {}),
      vaultSlotId: slotId,
      ...(parentSlotId ? { branchedFromSlotId: parentSlotId } : {}),
      lastVaultSavedAt: savedAt,
    };

    const meta = {
      slotId,
      campaignId,
      label,
      branchName,
      parentSlotId,
      slotKind,
      title,
      episode,
      sceneTitle,
      revision,
      sourceDevice,
      savedAt,
      sizeBytes: 0,
    };

    const fullPath = this._slotPath(slotId);
    atomicWriteJson(fullPath, { slot: meta, state: clonedState });
    meta.sizeBytes = fs.statSync(fullPath).size;

    this.slots.set(slotId, meta);
    this._persistIndex();

    return {
      ok: true,
      slot: meta,
      ...(backupSlot ? { backupSlot } : {}),
    };
  }

  /**
   * Auto-copy a full snapshot on solo `/api/sync/handshake` if `(campaignId, revision)` isn't snapshotted yet.
   */
  autoSnapshotIfNew({ state, campaignId, sourceDevice = 'client', label = '' } = {}) {
    if (!state || typeof state !== 'object') return null;
    const cid = cleanStr(campaignId || state.campaign?.id || '', 100);
    const rev = Number.isFinite(Number(state.revision)) ? Math.trunc(Number(state.revision)) : 1;
    const existing = Array.from(this.slots.values()).find(
      (s) => s.campaignId === cid && s.revision === rev && s.slotKind === 'auto-sync',
    );
    if (existing) return existing;
    const saved = this.saveSlot({
      state,
      campaignId: cid,
      slotKind: 'auto-sync',
      mode: 'snapshot',
      sourceDevice,
      label: label || `☁ 自动同步 · ${state.scene?.title || '进度'} (rev ${rev})`,
    });
    return saved.slot;
  }

  getSlot(slotId) {
    const cleanId = this._validateSlotId(slotId);
    const fullPath = this._slotPath(cleanId);
    if (!fs.existsSync(fullPath)) {
      throw httpError(404, 'VAULT_SLOT_NOT_FOUND', `找不到云端存档槽位 ${cleanId}。`);
    }
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    if (!parsed || !parsed.state) {
      throw httpError(500, 'VAULT_SLOT_CORRUPT', `云端存档槽位 ${cleanId} 数据损坏。`);
    }
    return {
      slot: this.slots.get(cleanId) || parsed.slot,
      state: parsed.state,
    };
  }

  deleteSlot(slotId) {
    const cleanId = this._validateSlotId(slotId);
    if (!this.slots.has(cleanId) && !fs.existsSync(this._slotPath(cleanId))) {
      throw httpError(404, 'VAULT_SLOT_NOT_FOUND', `找不到云端存档槽位 ${cleanId}。`);
    }
    this.slots.delete(cleanId);
    try {
      const p = this._slotPath(cleanId);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch { /* ignore */ }
    this._persistIndex();
    return { ok: true, deletedSlotId: cleanId };
  }
}
