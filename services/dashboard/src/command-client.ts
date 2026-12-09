// Forwards on/off requests to the command service with the dashboard's org-bound token.
// The dashboard itself never writes to the database (ADR-0010, ADR-0011).
// [impl REQ-DASH-005] [impl REQ-DASH-008]

export interface Forwarded {
  status: number;
  body: unknown;
}

export interface CommandClient {
  state(deviceId: string): Promise<Forwarded>;
  setRelay(deviceId: string, on: boolean): Promise<Forwarded>;
  setOutput(deviceId: string, channel: string, value: number | boolean): Promise<Forwarded>;
}

export function createCommandClient(baseUrl: string, token: string, orgId: string, timeoutMs = 5000): CommandClient {
  const call = async (path: string, init: RequestInit = {}): Promise<Forwarded> => {
    try {
      const res = await fetch(`${baseUrl}/v1/orgs/${encodeURIComponent(orgId)}/devices/${path}`, {
        ...init,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      return { status: res.status, body: await res.json() };
    } catch {
      return { status: 503, body: { error: 'command service unavailable' } };
    }
  };
  return {
    state: (deviceId) => call(encodeURIComponent(deviceId)),
    setRelay: (deviceId, on) => call(`${encodeURIComponent(deviceId)}/relay`, { method: 'POST', body: JSON.stringify({ on }) }),
    setOutput: (deviceId, channel, value) =>
      call(`${encodeURIComponent(deviceId)}/outputs/${encodeURIComponent(channel)}`, { method: 'POST', body: JSON.stringify({ value }) }),
  };
}
