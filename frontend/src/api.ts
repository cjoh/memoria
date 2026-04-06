const BASE = '/api'

export interface Profile {
  name: string
  wiki_root: string
  display_name: string
}

export interface Artifact {
  id: string
  type: string
  title: string
  created: string
  updated: string
  tags: string[]
  profile: string
  content: string
  filename: string
}

export interface Briefing {
  filename: string
  stem: string
  title: string
  created: string | null
  content: string
}

export interface Secret {
  key: string
  value: string
  sensitive: boolean
}

export interface GatewayHealth {
  running: boolean
  pid: number | null
  gateway_state: string
  platforms: Record<string, { state: string; updated_at?: string; error_code?: string }>
  source?: string
  error?: string
}

export interface Capabilities {
  hermes_mode: boolean
  workspace: boolean
  gateway_health: boolean
  gateway_health_url: string | null
  version: string
}

export interface WorkspaceFile {
  path: string
  name: string
  dir: string
  size: number
}

export interface WorkspaceIndex {
  workspace: string | null
  files: WorkspaceFile[]
  configured: boolean
}

export const api = {
  capabilities: {
    get: (): Promise<Capabilities> =>
      fetch(`${BASE}/capabilities`).then(r => r.json()),
  },
  profiles: {
    list: (): Promise<Profile[]> =>
      fetch(`${BASE}/profiles/`).then(r => r.json()),
  },
  artifacts: {
    list: (profile: string, type?: string): Promise<Artifact[]> =>
      fetch(`${BASE}/artifacts/${profile}${type ? `?type=${type}` : ''}`).then(r => r.json()),
    get: (profile: string, id: string): Promise<Artifact> =>
      fetch(`${BASE}/artifacts/${profile}/${id}`).then(r => r.json()),
    create: (profile: string, data: { type: string; title: string; content: string; tags: string[] }): Promise<Artifact> =>
      fetch(`${BASE}/artifacts/${profile}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }).then(r => r.json()),
    update: (profile: string, id: string, data: Partial<Artifact>): Promise<Artifact> =>
      fetch(`${BASE}/artifacts/${profile}/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }).then(r => r.json()),
    delete: (profile: string, id: string): Promise<{ deleted: boolean }> =>
      fetch(`${BASE}/artifacts/${profile}/${id}`, { method: 'DELETE' }).then(r => r.json()),
    search: (profile: string, q: string): Promise<Artifact[]> =>
      fetch(`${BASE}/artifacts/${profile}/search?q=${encodeURIComponent(q)}`).then(r => r.json()),
  },
  briefings: {
    calendar: (profile: string): Promise<string[]> =>
      fetch(`${BASE}/briefings/${profile}/calendar`).then(r => r.json()),
    forDate: (profile: string, date: string): Promise<Briefing[]> =>
      fetch(`${BASE}/briefings/${profile}/date/${date}`).then(r => r.json()),
    recent: (profile: string, limit = 10): Promise<Briefing[]> =>
      fetch(`${BASE}/briefings/${profile}/recent?limit=${limit}`).then(r => r.json()),
  },
  secrets: {
    list: (profile: string): Promise<Secret[]> =>
      fetch(`${BASE}/secrets/${profile}`).then(r => r.json()),
    update: (profile: string, key: string, value: string) =>
      fetch(`${BASE}/secrets/${profile}/${key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value }),
      }).then(r => r.json()),
    create: (profile: string, key: string, value: string) =>
      fetch(`${BASE}/secrets/${profile}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value }),
      }).then(r => r.json()),
    delete: (profile: string, key: string) =>
      fetch(`${BASE}/secrets/${profile}/${key}`, { method: 'DELETE' }).then(r => r.json()),
  },
  soul: {
    files: (profile: string): Promise<WorkspaceIndex> =>
      fetch(`${BASE}/soul/${profile}/files`).then(r => r.json()),
    getFile: (profile: string, path: string): Promise<{ path: string; content: string }> =>
      fetch(`${BASE}/soul/${profile}/file?path=${encodeURIComponent(path)}`).then(r => r.json()),
    updateFile: (profile: string, path: string, content: string): Promise<{ saved: boolean }> =>
      fetch(`${BASE}/soul/${profile}/file?path=${encodeURIComponent(path)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      }).then(r => r.json()),
    gatewayHealth: (profile: string): Promise<GatewayHealth> =>
      fetch(`${BASE}/soul/${profile}/gateway`).then(r => r.json()),
    gatewayRestart: (profile: string): Promise<{ restarted: boolean }> =>
      fetch(`${BASE}/soul/${profile}/gateway/restart`, { method: 'POST' }).then(r => r.json()),
  },
}
