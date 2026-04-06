import { useState, useEffect, useCallback } from 'react'
import { api, type GatewayHealth, type Capabilities } from '../api'
import { Save, RefreshCw, Wifi, WifiOff, AlertCircle, CheckCircle } from 'lucide-react'

interface Props {
  profile: string
  caps: Capabilities | null
}

function GatewayBadge({ health, onRestart }: { health: GatewayHealth | null; onRestart: () => void; restarting: boolean }) {
  if (!health) return null

  const platforms = Object.entries(health.platforms || {})

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-1.5">
        {health.running ? (
          <Wifi size={13} className="text-green-400" />
        ) : (
          <WifiOff size={13} className="text-red-400" />
        )}
        <span className={`text-xs font-medium ${health.running ? 'text-green-400' : 'text-red-400'}`}>
          {health.running ? 'Online' : 'Offline'}
        </span>
      </div>
      {platforms.map(([name, info]) => (
        <div key={name} className="flex items-center gap-1">
          <span className={`w-1.5 h-1.5 rounded-full ${info.state === 'connected' ? 'bg-green-400' : 'bg-yellow-400'}`} />
          <span className="text-xs text-gray-500 capitalize">{name}</span>
        </div>
      ))}
      {health.pid && (
        <span className="text-xs text-gray-600">pid {health.pid}</span>
      )}
      <button
        onClick={onRestart}
        className="flex items-center gap-1 px-2 py-1 text-xs bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white rounded transition-colors"
        title="Restart gateway"
      >
        <RefreshCw size={11} />
        Restart
      </button>
    </div>
  )
}

export default function SoulPage({ profile, caps }: Props) {
  const showGateway = caps?.gateway_health ?? false
  const [content, setContent] = useState('')
  const [original, setOriginal] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle')
  const [health, setHealth] = useState<GatewayHealth | null>(null)
  const [restarting, setRestarting] = useState(false)
  const [restartStatus, setRestartStatus] = useState<'idle' | 'restarted' | 'error'>('idle')

  const loadSoul = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.soul.get(profile)
      setContent(data.content)
      setOriginal(data.content)
    } catch (e) {
      console.error('Failed to load SOUL.md', e)
    } finally {
      setLoading(false)
    }
  }, [profile])

  const loadHealth = useCallback(async () => {
    try {
      const data = await api.soul.gatewayHealth(profile)
      setHealth(data)
    } catch (e) {
      console.error('Failed to load gateway health', e)
    }
  }, [profile])

  useEffect(() => {
    loadSoul()
    if (showGateway) {
      loadHealth()
      const interval = setInterval(loadHealth, 15000)
      return () => clearInterval(interval)
    }
  }, [loadSoul, loadHealth, showGateway])

  const handleSave = async () => {
    setSaving(true)
    setSaveStatus('idle')
    try {
      await api.soul.update(profile, content)
      setOriginal(content)
      setSaveStatus('saved')
      setTimeout(() => setSaveStatus('idle'), 2500)
    } catch (e) {
      setSaveStatus('error')
    } finally {
      setSaving(false)
    }
  }

  const handleRestart = async () => {
    setRestarting(true)
    setRestartStatus('idle')
    try {
      await api.soul.gatewayRestart(profile)
      setRestartStatus('restarted')
      setTimeout(() => {
        setRestartStatus('idle')
        loadHealth()
      }, 3000)
    } catch (e) {
      setRestartStatus('error')
    } finally {
      setRestarting(false)
    }
  }

  const isDirty = content !== original

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full text-gray-500 text-sm">
        Loading SOUL.md...
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 flex-shrink-0">
        <div>
          <h2 className="text-white font-semibold">Soul Editor</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Editing SOUL.md for <span className="text-gray-400 font-medium">{profile}</span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          {saveStatus === 'saved' && (
            <span className="flex items-center gap-1 text-xs text-green-400">
              <CheckCircle size={12} /> Saved
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="flex items-center gap-1 text-xs text-red-400">
              <AlertCircle size={12} /> Save failed
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={!isDirty || saving}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-colors ${
              isDirty
                ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                : 'bg-gray-800 text-gray-500 cursor-not-allowed'
            }`}
          >
            <Save size={13} />
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {/* Gateway Status Bar — only shown when gateway_health is enabled */}
      {showGateway && (
        <div className="flex items-center justify-between px-6 py-2.5 bg-gray-900 border-b border-gray-800 flex-shrink-0">
          <span className="text-xs text-gray-500 font-medium uppercase tracking-wider">Gateway</span>
          <div className="flex items-center gap-2">
            {restartStatus === 'restarted' && (
              <span className="text-xs text-green-400">Restarted — reconnecting...</span>
            )}
            {restartStatus === 'error' && (
              <span className="text-xs text-red-400">Restart failed</span>
            )}
            <GatewayBadge
              health={health}
              onRestart={handleRestart}
              restarting={restarting}
            />
          </div>
        </div>
      )}

      {/* Editor */}
      <div className="flex-1 overflow-hidden flex flex-col p-6">
        <div className="flex-1 overflow-hidden rounded-lg border border-gray-700 bg-gray-900">
          <div className="flex items-center justify-between px-4 py-2 border-b border-gray-700 bg-gray-800">
            <span className="text-xs text-gray-400 font-mono">SOUL.md</span>
            {isDirty && (
              <span className="text-xs text-yellow-400">● unsaved changes</span>
            )}
          </div>
          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            className="w-full h-full p-4 bg-transparent text-gray-200 text-sm font-mono resize-none focus:outline-none leading-relaxed"
            style={{ height: 'calc(100% - 37px)' }}
            placeholder="# Soul\n\nDefine who this agent is..."
            spellCheck={false}
          />
        </div>
      </div>
    </div>
  )
}
