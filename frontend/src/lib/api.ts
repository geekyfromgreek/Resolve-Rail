import { staticEngine } from './staticEngine';
import type {
  CanonicalRecord,
  CaseDetail,
  LedgerEntry,
  LedgerVerification,
  OrgProfileItem,
  OutboundLogItem,
  ScenarioFixture,
  TelemetryResponse,
} from '../types';

const FORCED_STATIC = import.meta.env.VITE_STATIC_MODE === 'true';
let detectedStatic = FORCED_STATIC;
let probedBackend = FORCED_STATIC;

export function getRuntimeMode(): 'fastapi' | 'browser_sandbox' {
  return detectedStatic ? 'browser_sandbox' : 'fastapi';
}

async function ensureMode(): Promise<boolean> {
  if (probedBackend) return detectedStatic;
  probedBackend = true;
  try {
    const r = await fetch('/api/health');
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !ct.includes('application/json')) {
      detectedStatic = true;
    }
  } catch {
    detectedStatic = true;
  }
  return detectedStatic;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (await ensureMode()) {
    throw new Error('STATIC_MODE');
  }
  const resp = await fetch(url, init);
  const contentType = resp.headers.get('content-type') || '';
  if (!resp.ok) {
    const errBody = contentType.includes('application/json') ? await resp.json().catch(() => ({})) : {};
    throw new Error(errBody.detail || `Request failed (${resp.status})`);
  }
  if (!contentType.includes('application/json')) {
    throw new Error('Unexpected non-JSON response from API server.');
  }
  return resp.json() as Promise<T>;
}

export const api = {
  async listScenarios(): Promise<{ scenarios: ScenarioFixture[]; use_cached_ai: boolean }> {
    try {
      return await fetchJson('/api/scenarios');
    } catch (e: any) {
      if (e.message === 'STATIC_MODE' || e instanceof TypeError) {
        detectedStatic = true;
        return staticEngine.listScenarios();
      }
      throw e;
    }
  },

  async createCase(form: {
    raw_text: string;
    language: string;
    authorizing_user: string;
    scenario_id?: string;
    pack_id?: string;
    sample_attachments?: ScenarioFixture['sample_attachments'];
    files?: File[];
  }): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        const fd = new FormData();
        fd.append('raw_text', form.raw_text);
        fd.append('language', form.language);
        fd.append('authorizing_user', form.authorizing_user);
        if (form.scenario_id) fd.append('scenario_id', form.scenario_id);
        if (form.pack_id) fd.append('pack_id', form.pack_id);
        fd.append('sample_attachments_json', JSON.stringify(form.sample_attachments || []));
        for (const f of form.files || []) fd.append('files', f);
        return await fetchJson('/api/cases', { method: 'POST', body: fd });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.createCase(form);
  },

  async getCase(caseId: string): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/cases/${caseId}`);
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.getCase(caseId);
  },

  async confirmAndPlan(caseId: string, canonical: CanonicalRecord, authorizingUser?: string): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/cases/${caseId}/plan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ canonical, authorizing_user: authorizingUser }),
        });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.confirmAndPlan(caseId, canonical, authorizingUser);
  },

  async composeDrafts(caseId: string): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/cases/${caseId}/drafts`, { method: 'POST' });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.composeDrafts(caseId);
  },

  async patchDraft(
    draftId: string,
    patch: { payload?: Record<string, unknown>; selected_evidence?: string[]; included?: boolean },
  ): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/drafts/${draftId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.patchDraft(draftId, patch);
  },

  async dispatchCase(caseId: string, authorizingUser: string, relayPermitted: boolean): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/cases/${caseId}/dispatch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ authorizing_user: authorizingUser, relay_permitted: relayPermitted }),
        });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.dispatchCase(caseId, authorizingUser, relayPermitted);
  },

  async answerQuestion(qId: string, answerText: string): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        const res = await fetchJson<{ case: CaseDetail }>(`/api/questions/${qId}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answer_text: answerText }),
        });
        return res.case;
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.answerQuestion(qId, answerText);
  },

  async getSandboxConsole(orgSlug: string): Promise<{ org: any; tickets: any[]; questions: any[] }> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/sandbox/${orgSlug}`);
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.getSandboxConsole(orgSlug);
  },

  async sandboxAction(orgSlug: string, caseId: string, action: string, note = '', questionPrompt = ''): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        const res = await fetchJson<{ case: CaseDetail }>(`/api/sandbox/${orgSlug}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ case_id: caseId, action, note, question_prompt: questionPrompt }),
        });
        return res.case;
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.sandboxAction(orgSlug, caseId, action, note, questionPrompt);
  },

  async fastForwardSla(ticketId: string): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        const res = await fetchJson<{ case: CaseDetail }>(`/api/demo/sla-breach/${ticketId}`, { method: 'POST' });
        return res.case;
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.fastForwardSla(ticketId);
  },

  async approveEscalation(caseId: string, escId: string): Promise<CaseDetail> {
    if (!detectedStatic) {
      try {
        const res = await fetchJson<{ case: CaseDetail }>(`/api/cases/${caseId}/escalations/${escId}/approve`, { method: 'POST' });
        return res.case;
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.approveEscalation(caseId, escId);
  },

  async verifyLedger(caseId: string): Promise<LedgerVerification> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/cases/${caseId}/ledger/verify`, { method: 'POST' });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.verifyCaseLedger(caseId);
  },

  async tamperLedger(caseId: string, action: 'tamper' | 'restore'): Promise<{ verification: LedgerVerification; entries: LedgerEntry[] }> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/demo/ledger-tamper/${caseId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.tamperLedger(caseId, action);
  },

  downloadForensicPdf(caseId: string): void {
    if (detectedStatic) {
      staticEngine.downloadPdfClientSide(caseId);
      return;
    }
    window.open(`/api/cases/${caseId}/forensic-pack.pdf`, '_blank', 'noopener');
  },

  async listOrgs(): Promise<{ orgs: OrgProfileItem[]; external_packs: any[] }> {
    if (!detectedStatic) {
      try {
        return await fetchJson('/api/orgs');
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.listOrgs();
  },

  async hotswapOrgs(opts: { pack_name?: string; raw_profile?: any }): Promise<{ status: string; pack_id: string; loaded_orgs: string[] }> {
    if (!detectedStatic) {
      try {
        return await fetchJson('/api/orgs/hotswap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(opts),
        });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.hotswapOrgs(opts);
  },

  async listOutbound(): Promise<{ logs: OutboundLogItem[] }> {
    if (!detectedStatic) {
      try {
        return await fetchJson('/api/outbound');
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.listOutbound();
  },

  async getReceiver(token: string): Promise<any> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/receiver/${token}`);
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.getReceiver(token);
  },

  async respondReceiver(token: string, action: string, note: string, questionPrompt: string): Promise<any> {
    if (!detectedStatic) {
      try {
        return await fetchJson(`/api/receiver/${token}/respond`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, note, question_prompt: questionPrompt }),
        });
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.respondReceiver(token, action, note, questionPrompt);
  },

  async getTelemetry(): Promise<TelemetryResponse> {
    if (!detectedStatic) {
      try {
        return await fetchJson('/api/telemetry');
      } catch (e: any) {
        if (e.message !== 'STATIC_MODE' && !(e instanceof TypeError)) throw e;
        detectedStatic = true;
      }
    }
    return staticEngine.getTelemetry();
  },
};
