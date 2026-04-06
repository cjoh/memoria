import { useState, useEffect, useCallback } from 'react'
import { api, type GatewayHealth, type Capabilities, type WorkspaceFile } from '../api'
import {
  Save, RefreshCw, Wifi, WifiOff, AlertCircle, CheckCircle,
  FileText, ChevronRight, ChevronDown, FolderOpen, Folder,
} from 'lucide-react'

interface Props {
  profile: string
  caps: Capabilities | null
}

// ── Gateway badge ─────────────────────────────────────────────────────────────

function GatewayBadge({
  health, onRestart, restarting,
}: {
  health: GatewayHealth | null
  onRestart: () => void
  restarting: boolean
}) {
  if (!health) return <span className="text-xs text-gray-600">Checking...</span>
  const platforms = Object.entries(health.platforms || {})
  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-1.5">
        {health.running
          ? <Wifi size={13} className="text-green-400" />
          : <WifiOff size={13} className="text-red-400" />}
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
      {health.pid && <span className="text-xs text-gray-600">pid {health.pid}</span>}
      <button
        onClick={onRestart}
        disabled={restarting}
        className="flex items-center gap-1 px-2 py-1 text-xs bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white rounded transition-colors disabled:opacity-50"
      >
        <RefreshCw size={11} className={restarting ? 'animate-spin' : ''} />
        {restarting ? 'Restarting...' : 'Restart'}
      </button>
    </div>
  )
}

// ── File tree ─────────────────────────────────────────────────────────────────

interface TreeNode {
  name: string
  path: string | null    // null = directory
  children: TreeNode[]
  isDir: boolean
}

function buildTree(files: WorkspaceFile[]): TreeNode[] {
  const root: TreeNode[] = []
  const dirMap = new Map<string, TreeNode>()

  // Sort: root files first, then directories
  const sorted = [...files].sort((a, b) => {
    const aDepth = a.dir ? a.dir.split('/').length : 0
    const bDepth = b.dir ? b.dir.split('/').length : 0
    if (aDepth !== bDepth) return aDepth - bDepth
    return a.path.localeCompare(b.path)
  })

  for (const file of sorted) {
    const fileNode: TreeNode = {
      name: file.name,
      path: file.path,
      children: [],
      isDir: false,
    }

    if (!file.dir) {
      root.push(fileNode)
    } else {
      // Ensure all parent directories exist
      const parts = file.dir.split('/')
      let currentPath = ''
      let parentList = root

      for (const part of parts) {
        currentPath = currentPath ? `${currentPath}/${part}` : part
        if (!dirMap.has(currentPath)) {
          const dirNode: TreeNode = {
            name: part,
            path: null,
            children: [],
            isDir: true,
          }
          parentList.push(dirNode)
          dirMap.set(currentPath, dirNode)
        }
        const dirNode = dirMap.get(currentPath)!
        parentList = dirNode.children
      }

      parentList.push(fileNode)
    }
  }

  return root
}

function TreeItem({
  node,
  selectedPath,
  onSelect,
  depth = 0,
}: {
  node: TreeNode
  selectedPath: string | null
  onSelect: (path: string) => void
  depth?: number
}) {
  const [open, setOpen] = useState(depth === 0)

  if (node.isDir) {
    return (
      <div>
        <button
          onClick={() => setOpen(o => !o)}
          className="flex items-center gap-1.5 w-full px-2 py-1 text-left text-xs text-gray-400 hover:text-gray-200 transition-colors rounded"
          style={{ paddingLeft: `${8 + depth * 12}px` }}
        >
          {open
            ? <><ChevronDown size={11} /><FolderOpen size={12} className="text-yellow-500/70" /></>
            : <><ChevronRight size={11} /><Folder size={12} className="text-yellow-500/50" /></>}
          <span className="truncate">{node.name}</span>
        </button>
        {open && node.children.map((child, i) => (
          <TreeItem
            key={i}
            node={child}
            selectedPath={selectedPath}
            onSelect={onSelect}
            depth={depth + 1}
          />
        ))}
      </div>
    )
  }

  const isSelected = node.path === selectedPath
  return (
    <button
      onClick={() => node.path && onSelect(node.path)}
      className={`flex items-center gap-1.5 w-full px-2 py-1 text-left text-xs rounded transition-colors truncate ${
        isSelected
          ? 'bg-indigo-600/20 text-indigo-300'
          : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
      }`}
      style={{ paddingLeft: `${8 + depth * 12}px` }}
    >
      <FileText size={11} className="flex-shrink-0" />
      <span className="truncate">{node.name}</span>
    </button>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function SoulPage({ profile, caps }: Props) {
  const showGateway = caps?.gateway_health ?? false

  const [files, setFiles] = useState<WorkspaceFile[]>([])
  const [workspace, setWorkspace] = useState<string | null>(null)
  const [configured, setConfigured] = useState(false)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [original, setOriginal] = useState('')
  const [loadingFiles, setLoadingFiles] = useState(true)
  const [loadingFile, setLoadingFile] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle')
  const [health, setHealth] = useState<GatewayHealth | null>(null)
  const [restarting, setRestarting] = useState(false)
  const [restartStatus, setRestartStatus] = useState<'idle' | 'restarted' | 'error'>('idle')

  const loadFiles = useCallback(async () => {
    setLoadingFiles(true)
    try {
      const data = await api.soul.files(profile)
      setFiles(data.files)
      setWorkspace(data.workspace)
      setConfigured(data.configured)
      // Auto-select first file
      if (data.files.length > 0 && !selectedPath) {
        setSelectedPath(data.files[0].path)
      }
    } catch (e) {
      console.error('Failed to load workspace files', e)
    } finally {
      setLoadingFiles(false)
    }
  }, [profile]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadFile = useCallback(async (path: string) => {
    setLoadingFile(true)
    setSaveStatus('idle')
    try {
      const data = await api.soul.getFile(profile, path)
      setContent(data.content)
      setOriginal(data.content)
    } catch (e) {
      console.error('Failed to load file', e)
    } finally {
      setLoadingFile(false)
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
    loadFiles()
    if (showGateway) {
      loadHealth()
      const interval = setInterval(loadHealth, 15000)
      return () => clearInterval(interval)
    }
  }, [profile]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (selectedPath) loadFile(selectedPath)
  }, [selectedPath, loadFile])

  const handleSave = async () => {
    if (!selectedPath) return
    setSaving(true)
    setSaveStatus('idle')
    try {
      await api.soul.updateFile(profile, selectedPath, content)
      setOriginal(content)
      setSaveStatus('saved')
      setTimeout(() => setSaveStatus('idle'), 2500)
    } catch {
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
      setTimeout(() => { setRestartStatus('idle'); loadHealth() }, 3000)
    } catch {
      setRestartStatus('error')
    } finally {
      setRestarting(false)
    }
  }

  const isDirty = content !== original
  const tree = buildTree(files)

  return (
    <div className="flex flex-col h-full">

      {/* Gateway bar */}
      {showGateway && (
        <div className="flex items-center justify-between px-6 py-2.5 bg-gray-900 border-b border-gray-800 flex-shrink-0">
          <span className="text-xs text-gray-500 font-medium uppercase tracking-wider">Gateway</span>
          <div className="flex items-center gap-2">
            {restartStatus === 'restarted' && <span className="text-xs text-green-400">Restarting...</span>}
            {restartStatus === 'error' && <span className="text-xs text-red-400">Restart failed</span>}
            <GatewayBadge health={health} onRestart={handleRestart} restarting={restarting} />
          </div>
        </div>
      )}

      {/* Body: file tree + editor */}
      <div className="flex flex-1 overflow-hidden">

        {/* File tree sidebar */}
        <aside className="w-52 flex-shrink-0 bg-gray-900 border-r border-gray-800 flex flex-col overflow-hidden">
          <div className="px-3 py-2.5 border-b border-gray-800">
            <p className="text-xs text-gray-500 font-medium uppercase tracking-wider">Files</p>
            {workspace && (
              <p className="text-xs text-gray-600 mt-0.5 truncate" title={workspace}>
                {workspace.replace(/^\/Users\/[^/]+/, '~')}
              </p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto py-1">
            {loadingFiles ? (
              <p className="px-3 py-4 text-xs text-gray-600">Loading...</p>
            ) : !configured ? (
              <div className="px-3 py-4">
                <p className="text-xs text-gray-500">No workspace configured.</p>
                <p className="text-xs text-gray-600 mt-1">Set MEMORIA_WORKSPACE or HERMES_MODE=true.</p>
              </div>
            ) : files.length === 0 ? (
              <p className="px-3 py-4 text-xs text-gray-600">No .md files found.</p>
            ) : (
              tree.map((node, i) => (
                <TreeItem
                  key={i}
                  node={node}
                  selectedPath={selectedPath}
                  onSelect={setSelectedPath}
                />
              ))
            )}
          </div>
        </aside>

        {/* Editor panel */}
        <div className="flex-1 flex flex-col overflow-hidden">

          {/* Editor toolbar */}
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-800 flex-shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {selectedPath ? (
                <>
                  <FileText size={13} className="text-gray-500 flex-shrink-0" />
                  <span className="text-sm text-gray-300 font-mono truncate">{selectedPath}</span>
                  {isDirty && <span className="text-xs text-yellow-400 flex-shrink-0">● unsaved</span>}
                </>
              ) : (
                <span className="text-sm text-gray-600">Select a file</span>
              )}
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {saveStatus === 'saved' && (
                <span className="flex items-center gap-1 text-xs text-green-400">
                  <CheckCircle size={11} /> Saved
                </span>
              )}
              {saveStatus === 'error' && (
                <span className="flex items-center gap-1 text-xs text-red-400">
                  <AlertCircle size={11} /> Failed
                </span>
              )}
              <button
                onClick={handleSave}
                disabled={!isDirty || saving || !selectedPath}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                  isDirty && selectedPath
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    : 'bg-gray-800 text-gray-600 cursor-not-allowed'
                }`}
              >
                <Save size={12} />
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>

          {/* Textarea */}
          {loadingFile ? (
            <div className="flex-1 flex items-center justify-center text-gray-600 text-sm">
              Loading...
            </div>
          ) : !selectedPath ? (
            <div className="flex-1 flex items-center justify-center text-gray-600 text-sm">
              Select a file from the sidebar
            </div>
          ) : (
            <textarea
              value={content}
              onChange={e => setContent(e.target.value)}
              className="flex-1 w-full p-4 bg-gray-950 text-gray-200 text-sm font-mono resize-none focus:outline-none leading-relaxed"
              placeholder="# Empty file"
              spellCheck={false}
            />
          )}
        </div>
      </div>
    </div>
  )
}
