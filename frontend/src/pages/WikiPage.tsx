import { useState, useEffect, useCallback } from 'react'
import { api, type Artifact } from '../api'
import {
  Plus, Search, X, Tag, Calendar, Edit3, Trash2, Save, ChevronLeft,
  Users, Lightbulb, Workflow, Radio,
} from 'lucide-react'
import MarkdownIt from 'markdown-it'

const md = new MarkdownIt({ html: false, linkify: true, typographer: true })

const TYPE_COLORS: Record<string, string> = {
  note: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  decision: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
  person: 'bg-green-500/20 text-green-300 border-green-500/30',
  procedure: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
  diagram: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
  audio: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  presentation: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  briefing: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
}

const ARTIFACT_TYPES = ['note', 'decision', 'person', 'procedure', 'diagram', 'audio', 'presentation']

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  } catch { return iso }
}

// ── Type-specific header component ──────────────────────────────────────────

interface ArtifactHeaderProps {
  artifact: Artifact
  onTagClick: (tag: string) => void
}

function ArtifactHeader({ artifact, onTagClick }: ArtifactHeaderProps) {
  const { type, title, tags, created } = artifact

  if (type === 'person') {
    return (
      <div className="mx-6 mt-4 mb-2 p-4 bg-green-900/20 border border-green-700/30 rounded-lg flex items-start gap-4">
        <div className="flex-shrink-0 w-12 h-12 bg-green-600/30 rounded-full flex items-center justify-center">
          <Users size={22} className="text-green-400" />
        </div>
        <div className="min-w-0">
          <h3 className="text-xl font-semibold text-white mb-1">{title}</h3>
          <div className="flex flex-wrap gap-1.5 mb-1">
            {tags.map(tag => (
              <button
                key={tag}
                onClick={() => onTagClick(tag)}
                className="flex items-center gap-0.5 text-xs bg-green-800/40 text-green-300 px-2 py-0.5 rounded hover:bg-green-700/50 transition-colors"
              >
                <Tag size={9} />{tag}
              </button>
            ))}
          </div>
          <span className="text-xs text-gray-500">Added {formatDate(created)}</span>
        </div>
      </div>
    )
  }

  if (type === 'decision') {
    return (
      <div className="mx-6 mt-4 mb-2 p-4 bg-yellow-900/20 border border-yellow-700/30 rounded-lg flex items-center gap-3">
        <Lightbulb size={20} className="text-yellow-400 flex-shrink-0" />
        <div>
          <span className="text-xs font-medium text-yellow-500 uppercase tracking-wide">Decision</span>
          <h3 className="text-lg font-semibold text-yellow-100">{title}</h3>
        </div>
      </div>
    )
  }

  if (type === 'procedure') {
    return (
      <div className="mx-6 mt-4 mb-2 p-4 bg-purple-900/20 border border-purple-700/30 rounded-lg flex items-center gap-3">
        <Workflow size={20} className="text-purple-400 flex-shrink-0" />
        <div>
          <span className="text-xs font-medium text-purple-400 uppercase tracking-wide">Procedure</span>
          <h3 className="text-lg font-semibold text-purple-100">{title}</h3>
        </div>
      </div>
    )
  }

  if (type === 'briefing') {
    return (
      <div className="mx-6 mt-4 mb-2 p-4 bg-teal-900/20 border border-teal-700/30 rounded-lg flex items-center gap-3">
        <Radio size={20} className="text-teal-400 flex-shrink-0" />
        <div>
          <span className="text-xs font-medium text-teal-400 uppercase tracking-wide">Briefing</span>
          <h3 className="text-lg font-semibold text-teal-100">{title}</h3>
        </div>
      </div>
    )
  }

  return null
}

// ── Main component ───────────────────────────────────────────────────────────

interface Props {
  profile: string
  typeFilter: string | null
}

export default function WikiPage({ profile, typeFilter }: Props) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Artifact[] | null>(null)
  const [searchLoading, setSearchLoading] = useState(false)
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [selected, setSelected] = useState<Artifact | null>(null)
  const [editing, setEditing] = useState(false)
  const [editContent, setEditContent] = useState('')
  const [editTitle, setEditTitle] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [newType, setNewType] = useState('note')
  const [newTitle, setNewTitle] = useState('')
  const [newContent, setNewContent] = useState('')
  const [newTags, setNewTags] = useState('')

  const load = useCallback(() => {
    setLoading(true)
    api.artifacts.list(profile, typeFilter || undefined)
      .then(setArtifacts)
      .finally(() => setLoading(false))
  }, [profile, typeFilter])

  useEffect(() => { load(); setSelected(null); setSearch(''); setTagFilter(null) }, [load])

  // Debounced backend search
  useEffect(() => {
    if (search.length < 3) {
      setSearchResults(null)
      return
    }
    const timer = setTimeout(() => {
      setSearchLoading(true)
      api.artifacts.search(profile, search)
        .then(results => setSearchResults(results))
        .catch(() => setSearchResults(null))
        .finally(() => setSearchLoading(false))
    }, 500)
    return () => clearTimeout(timer)
  }, [search, profile])

  // Determine displayed list
  const baseList = searchResults !== null ? searchResults : artifacts

  const displayList = baseList.filter(a => {
    const matchesSearch = searchResults !== null
      ? true // backend already filtered
      : !search || a.title.toLowerCase().includes(search.toLowerCase()) ||
        a.content.toLowerCase().includes(search.toLowerCase()) ||
        a.tags.some(t => t.toLowerCase().includes(search.toLowerCase()))
    const matchesTag = !tagFilter || a.tags.includes(tagFilter)
    return matchesSearch && matchesTag
  })

  const handleTagClick = (tag: string) => {
    setTagFilter(prev => prev === tag ? null : tag)
  }

  const handleCreate = async () => {
    if (!newTitle.trim()) return
    await api.artifacts.create(profile, {
      type: newType,
      title: newTitle.trim(),
      content: newContent,
      tags: newTags.split(',').map(t => t.trim()).filter(Boolean),
    })
    setShowCreate(false)
    setNewTitle(''); setNewContent(''); setNewTags(''); setNewType('note')
    load()
  }

  const handleSave = async () => {
    if (!selected) return
    const updated = await api.artifacts.update(profile, selected.id, {
      title: editTitle,
      content: editContent,
    })
    setSelected(updated)
    setEditing(false)
    load()
  }

  const handleDelete = async (artifact: Artifact) => {
    if (!confirm(`Delete "${artifact.title}"?`)) return
    await api.artifacts.delete(profile, artifact.id)
    setSelected(null)
    load()
  }

  return (
    <div className="flex h-full">
      {/* List panel */}
      <div className={`${selected ? 'hidden md:flex' : 'flex'} flex-col w-full md:w-80 lg:w-96 flex-shrink-0 border-r border-gray-800`}>
        {/* Header */}
        <div className="px-4 py-4 border-b border-gray-800 flex items-center justify-between">
          <h1 className="text-lg font-semibold text-white">Wiki</h1>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm rounded transition-colors"
          >
            <Plus size={14} /> New
          </button>
        </div>

        {/* Search */}
        <div className="px-3 py-2 border-b border-gray-800">
          <div className="relative">
            <Search size={14} className={`absolute left-3 top-1/2 -translate-y-1/2 ${searchLoading ? 'text-indigo-400 animate-pulse' : 'text-gray-500'}`} />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search… (backend search at 3+ chars)"
              className="w-full bg-gray-800 border border-gray-700 rounded pl-8 pr-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-indigo-500"
            />
            {search && (
              <button onClick={() => { setSearch(''); setSearchResults(null) }} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300">
                <X size={12} />
              </button>
            )}
          </div>
          {/* Active tag filter pill */}
          {tagFilter && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="text-xs text-gray-500">Tag:</span>
              <span className="flex items-center gap-1 text-xs bg-indigo-700/40 text-indigo-300 px-2 py-0.5 rounded border border-indigo-600/30">
                <Tag size={9} />{tagFilter}
                <button onClick={() => setTagFilter(null)} className="ml-1 text-indigo-400 hover:text-indigo-200">
                  <X size={10} />
                </button>
              </span>
            </div>
          )}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 text-center text-gray-500 text-sm">Loading...</div>
          ) : displayList.length === 0 ? (
            <div className="p-6 text-center text-gray-500 text-sm">
              {search || tagFilter ? 'No results' : 'No artifacts yet. Create one.'}
            </div>
          ) : (
            displayList.map(a => (
              <button
                key={a.id}
                onClick={() => { setSelected(a); setEditing(false) }}
                className={`w-full text-left px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/50 transition-colors ${selected?.id === a.id ? 'bg-gray-800' : ''}`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="text-sm font-medium text-gray-100 leading-snug">{a.title}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded border flex-shrink-0 capitalize ${TYPE_COLORS[a.type] || 'bg-gray-700 text-gray-300 border-gray-600'}`}>
                    {a.type}
                  </span>
                </div>
                {a.content && (
                  <p className="text-xs text-gray-500 line-clamp-2 mb-1.5">
                    {a.content.replace(/[#*`>[\]]/g, '').slice(0, 120)}
                  </p>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="flex items-center gap-1 text-xs text-gray-600">
                    <Calendar size={10} />
                    {formatDate(a.updated)}
                  </span>
                  {a.tags.slice(0, 3).map(tag => (
                    <button
                      key={tag}
                      onClick={e => { e.stopPropagation(); handleTagClick(tag) }}
                      className={`flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded transition-colors ${
                        tagFilter === tag
                          ? 'bg-indigo-600/40 text-indigo-300'
                          : 'text-gray-600 hover:text-indigo-400 hover:bg-gray-700/50'
                      }`}
                    >
                      <Tag size={9} />{tag}
                    </button>
                  ))}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Detail panel */}
      {selected ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Detail header */}
          <div className="px-6 py-4 border-b border-gray-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button onClick={() => setSelected(null)} className="md:hidden text-gray-400 hover:text-gray-200">
                <ChevronLeft size={18} />
              </button>
              {editing ? (
                <input
                  value={editTitle}
                  onChange={e => setEditTitle(e.target.value)}
                  className="bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-white font-semibold text-lg focus:outline-none focus:border-indigo-500 min-w-0 flex-1"
                />
              ) : (
                <h2 className="text-lg font-semibold text-white truncate">{selected.title}</h2>
              )}
              <span className={`text-xs px-2 py-0.5 rounded border flex-shrink-0 capitalize ${TYPE_COLORS[selected.type] || 'bg-gray-700 text-gray-300 border-gray-600'}`}>
                {selected.type}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {editing ? (
                <>
                  <button onClick={() => setEditing(false)} className="px-3 py-1.5 text-sm text-gray-400 hover:text-gray-200 transition-colors">Cancel</button>
                  <button onClick={handleSave} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm rounded transition-colors">
                    <Save size={14} /> Save
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => { setEditing(true); setEditTitle(selected.title); setEditContent(selected.content) }}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-400 hover:text-gray-200 transition-colors"
                  >
                    <Edit3 size={14} /> Edit
                  </button>
                  <button
                    onClick={() => handleDelete(selected)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-red-500 hover:text-red-400 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Meta */}
          {!editing && (
            <div className="px-6 py-2 border-b border-gray-800 flex items-center gap-4 flex-wrap">
              <span className="text-xs text-gray-500">Updated {formatDate(selected.updated)}</span>
              {selected.tags.map(tag => (
                <button
                  key={tag}
                  onClick={() => handleTagClick(tag)}
                  className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded transition-colors ${
                    tagFilter === tag
                      ? 'bg-indigo-600/40 text-indigo-300 border border-indigo-600/30'
                      : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-indigo-300'
                  }`}
                >
                  <Tag size={10} />{tag}
                </button>
              ))}
            </div>
          )}

          {/* Type-specific header (view mode only) */}
          {!editing && <ArtifactHeader artifact={selected} onTagClick={handleTagClick} />}

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {editing ? (
              <textarea
                value={editContent}
                onChange={e => setEditContent(e.target.value)}
                className="w-full h-full min-h-96 bg-gray-900 border border-gray-700 rounded p-4 text-gray-200 text-sm font-mono focus:outline-none focus:border-indigo-500 resize-none"
                placeholder="Write in markdown..."
              />
            ) : (
              <div
                className="prose-dark max-w-none"
                dangerouslySetInnerHTML={{ __html: md.render(selected.content || '_No content._') }}
              />
            )}
          </div>
        </div>
      ) : (
        <div className="hidden md:flex flex-1 items-center justify-center text-gray-600 text-sm">
          Select an artifact to view
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-lg w-full max-w-lg shadow-2xl">
            <div className="px-6 py-4 border-b border-gray-800 flex items-center justify-between">
              <h3 className="font-semibold text-white">New Artifact</h3>
              <button onClick={() => setShowCreate(false)} className="text-gray-400 hover:text-gray-200"><X size={18} /></button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="text-xs text-gray-400 mb-1.5 block">Type</label>
                <div className="flex flex-wrap gap-2">
                  {ARTIFACT_TYPES.map(t => (
                    <button
                      key={t}
                      onClick={() => setNewType(t)}
                      className={`px-2.5 py-1 rounded text-xs capitalize transition-colors ${newType === t ? `${TYPE_COLORS[t]} border` : 'bg-gray-800 text-gray-400 hover:text-gray-200'}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1.5 block">Title</label>
                <input
                  autoFocus
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleCreate()}
                  placeholder="Give it a title..."
                  className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1.5 block">Content (markdown)</label>
                <textarea
                  value={newContent}
                  onChange={e => setNewContent(e.target.value)}
                  placeholder="Start writing..."
                  rows={6}
                  className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-indigo-500 font-mono resize-none"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1.5 block">Tags (comma-separated)</label>
                <input
                  value={newTags}
                  onChange={e => setNewTags(e.target.value)}
                  placeholder="coachscale, product, decision"
                  className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-800 flex justify-end gap-3">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-gray-400 hover:text-gray-200 transition-colors">Cancel</button>
              <button
                onClick={handleCreate}
                disabled={!newTitle.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm rounded transition-colors"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
