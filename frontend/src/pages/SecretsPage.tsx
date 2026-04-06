import { useState, useEffect } from 'react'
import { api, type Secret } from '../api'
import { Eye, EyeOff, Edit2, Trash2, Plus, Save, X, AlertTriangle, Check } from 'lucide-react'

interface Props {
  profile: string
}

export default function SecretsPage({ profile }: Props) {
  const [secrets, setSecrets] = useState<Secret[]>([])
  const [loading, setLoading] = useState(true)
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  const load = () => {
    setLoading(true)
    api.secrets.list(profile).then(setSecrets).finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    setRevealed(new Set())
    setEditing(null)
    setShowAdd(false)
  }, [profile])

  const toggleReveal = (key: string) => {
    setRevealed(prev => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })
  }

  const handleSave = async (key: string) => {
    await api.secrets.update(profile, key, editValue)
    setSaved(key)
    setTimeout(() => setSaved(null), 2000)
    setEditing(null)
    load()
  }

  const handleDelete = async (key: string) => {
    if (!confirm(`Delete "${key}"? This cannot be undone.`)) return
    await api.secrets.delete(profile, key)
    load()
  }

  const handleAdd = async () => {
    if (!newKey.trim() || !newValue.trim()) return
    await api.secrets.create(profile, newKey.trim(), newValue.trim())
    setNewKey(''); setNewValue(''); setShowAdd(false)
    load()
  }

  const filtered = secrets.filter(s =>
    !search || s.key.toLowerCase().includes(search.toLowerCase())
  )

  const mask = (value: string) => {
    if (!value) return '—'
    if (value.length <= 8) return '•'.repeat(value.length)
    return value.slice(0, 4) + '•'.repeat(Math.min(value.length - 8, 20)) + value.slice(-4)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-6 py-4 border-b border-gray-800 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-white">Secrets</h1>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm rounded transition-colors"
        >
          <Plus size={14} /> Add Secret
        </button>
      </div>

      {/* Warning */}
      <div className="px-6 py-3 bg-amber-500/10 border-b border-amber-500/20 flex items-start gap-2">
        <AlertTriangle size={14} className="text-amber-400 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-amber-300">
          Changes write directly to <code className="font-mono bg-amber-500/10 px-1 rounded">.env</code> and take effect on gateway restart.
          Handle tokens and API keys with care.
        </p>
      </div>

      {/* Search */}
      <div className="px-6 py-3 border-b border-gray-800">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Filter by key name..."
          className="w-full max-w-sm bg-gray-800 border border-gray-700 rounded px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-indigo-500"
        />
      </div>

      {/* Add form */}
      {showAdd && (
        <div className="px-6 py-4 border-b border-gray-800 bg-gray-900/50">
          <p className="text-sm font-medium text-gray-300 mb-3">New Secret</p>
          <div className="flex items-end gap-3 flex-wrap">
            <div className="flex-1 min-w-48">
              <label className="text-xs text-gray-500 mb-1 block">Key</label>
              <input
                autoFocus
                value={newKey}
                onChange={e => setNewKey(e.target.value.toUpperCase())}
                placeholder="MY_API_KEY"
                className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-sm text-white font-mono placeholder-gray-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex-1 min-w-48">
              <label className="text-xs text-gray-500 mb-1 block">Value</label>
              <input
                value={newValue}
                onChange={e => setNewValue(e.target.value)}
                placeholder="sk-..."
                type="password"
                className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-sm text-white font-mono placeholder-gray-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { setShowAdd(false); setNewKey(''); setNewValue('') }}
                className="px-3 py-2 text-sm text-gray-400 hover:text-gray-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleAdd}
                disabled={!newKey.trim() || !newValue.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm rounded transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="p-6 text-center text-gray-500 text-sm">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-gray-500 text-sm">
            {search ? 'No matching keys.' : 'No secrets configured.'}
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-800">
                <th className="text-left px-6 py-3 text-xs text-gray-500 uppercase tracking-wider font-medium w-64">Key</th>
                <th className="text-left px-4 py-3 text-xs text-gray-500 uppercase tracking-wider font-medium">Value</th>
                <th className="px-4 py-3 w-32"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(secret => (
                <tr key={secret.key} className="border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors group">
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-2">
                      {secret.sensitive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0" title="Sensitive" />
                      )}
                      <code className="text-sm text-gray-200 font-mono">{secret.key}</code>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {editing === secret.key ? (
                      <input
                        autoFocus
                        value={editValue}
                        onChange={e => setEditValue(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSave(secret.key)
                          if (e.key === 'Escape') setEditing(null)
                        }}
                        className="bg-gray-800 border border-indigo-500 rounded px-3 py-1.5 text-sm text-white font-mono w-full max-w-md focus:outline-none"
                      />
                    ) : (
                      <code className="text-sm font-mono text-gray-400">
                        {saved === secret.key
                          ? <span className="text-green-400 flex items-center gap-1"><Check size={12} /> Saved</span>
                          : revealed.has(secret.key)
                            ? secret.value || '(empty)'
                            : mask(secret.value)
                        }
                      </code>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {editing === secret.key ? (
                        <>
                          <button onClick={() => handleSave(secret.key)} className="p-1.5 text-indigo-400 hover:text-indigo-300 transition-colors" title="Save">
                            <Save size={14} />
                          </button>
                          <button onClick={() => setEditing(null)} className="p-1.5 text-gray-400 hover:text-gray-200 transition-colors" title="Cancel">
                            <X size={14} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => toggleReveal(secret.key)} className="p-1.5 text-gray-500 hover:text-gray-300 transition-colors" title={revealed.has(secret.key) ? 'Hide' : 'Reveal'}>
                            {revealed.has(secret.key) ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                          <button
                            onClick={() => { setEditing(secret.key); setEditValue(secret.value) }}
                            className="p-1.5 text-gray-500 hover:text-gray-300 transition-colors"
                            title="Edit"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button onClick={() => handleDelete(secret.key)} className="p-1.5 text-gray-500 hover:text-red-400 transition-colors" title="Delete">
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
