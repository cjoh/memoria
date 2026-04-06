import { useState, useEffect } from 'react'
import { api, type Profile, type Capabilities } from './api'
import WikiPage from './pages/WikiPage'
import BriefingsPage from './pages/BriefingsPage'
import SecretsPage from './pages/SecretsPage'
import SoulPage from './pages/SoulPage'
import {
  BookOpen, Radio, Key, ChevronDown, Layers, Menu, X, Sparkles
} from 'lucide-react'

type Page = 'wiki' | 'briefings' | 'secrets' | 'soul'
type ArtifactFilter = string | null

const TYPE_COLORS: Record<string, string> = {
  note: 'bg-blue-500/20 text-blue-300',
  decision: 'bg-yellow-500/20 text-yellow-300',
  person: 'bg-green-500/20 text-green-300',
  procedure: 'bg-purple-500/20 text-purple-300',
  diagram: 'bg-pink-500/20 text-pink-300',
  audio: 'bg-orange-500/20 text-orange-300',
  presentation: 'bg-cyan-500/20 text-cyan-300',
}

export const TYPE_COLORS_EXPORT = TYPE_COLORS

export default function App() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [activeProfile, setActiveProfile] = useState<string>('default')
  const [page, setPage] = useState<Page>('wiki')
  const [typeFilter, setTypeFilter] = useState<ArtifactFilter>(null)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [caps, setCaps] = useState<Capabilities | null>(null)

  useEffect(() => {
    api.profiles.list().then(setProfiles).catch(console.error)
    api.capabilities.get().then(setCaps).catch(console.error)
  }, [])

  const currentProfile = profiles.find(p => p.name === activeProfile)
  const artifactTypes = ['note', 'decision', 'person', 'procedure', 'diagram', 'audio', 'presentation']

  const navItems: { id: Page; label: string; icon: React.ReactNode }[] = [
    { id: 'wiki', label: 'Wiki', icon: <BookOpen size={16} /> },
    { id: 'briefings', label: 'Briefings', icon: <Radio size={16} /> },
    { id: 'secrets', label: 'Secrets', icon: <Key size={16} /> },
    ...(caps?.soul_editor ? [{ id: 'soul' as Page, label: 'Soul', icon: <Sparkles size={16} /> }] : []),
  ]

  const handleNavClick = (id: Page) => {
    setPage(id)
    setTypeFilter(null)
    setSidebarOpen(false)
  }

  const handleTypeFilter = (t: string | null) => {
    setTypeFilter(t)
    setSidebarOpen(false)
  }

  const SidebarContent = () => (
    <>
      {/* Logo */}
      <div className="px-4 py-5 border-b border-gray-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers size={18} className="text-indigo-400" />
          <span className="text-white font-semibold tracking-tight">Memoria</span>
        </div>
        {/* Close button — mobile only */}
        <button
          onClick={() => setSidebarOpen(false)}
          className="md:hidden text-gray-400 hover:text-gray-200 transition-colors"
        >
          <X size={18} />
        </button>
      </div>

      {/* Profile Switcher */}
      <div className="px-3 py-3 border-b border-gray-800 relative">
        <button
          onClick={() => setProfileMenuOpen(o => !o)}
          className="w-full flex items-center justify-between px-3 py-2 rounded bg-gray-800 hover:bg-gray-700 text-sm text-gray-200 transition-colors"
        >
          <span className="truncate">{currentProfile?.display_name || 'Loading...'}</span>
          <ChevronDown size={14} className="text-gray-400 flex-shrink-0 ml-1" />
        </button>
        {profileMenuOpen && (
          <div className="absolute left-3 right-3 top-full mt-1 bg-gray-800 border border-gray-700 rounded shadow-xl z-50">
            {profiles.map(p => (
              <button
                key={p.name}
                onClick={() => {
                  setActiveProfile(p.name)
                  setProfileMenuOpen(false)
                  setTypeFilter(null)
                  setSidebarOpen(false)
                }}
                className={`w-full text-left px-3 py-2.5 text-sm transition-colors hover:bg-gray-700 ${activeProfile === p.name ? 'text-indigo-400' : 'text-gray-200'}`}
              >
                {p.display_name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="px-2 py-3 flex flex-col gap-0.5">
        {navItems.map(item => (
          <button
            key={item.id}
            onClick={() => handleNavClick(item.id)}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded text-sm transition-colors w-full text-left ${
              page === item.id
                ? 'bg-indigo-600/20 text-indigo-300'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </nav>

      {/* Type Filters */}
      {page === 'wiki' && (
        <div className="px-2 py-2 border-t border-gray-800">
          <p className="px-3 py-1 text-xs text-gray-500 uppercase tracking-wider font-medium">Types</p>
          <button
            onClick={() => handleTypeFilter(null)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs w-full text-left transition-colors ${
              typeFilter === null ? 'text-gray-100' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            All
          </button>
          {artifactTypes.map(t => (
            <button
              key={t}
              onClick={() => handleTypeFilter(t)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs w-full text-left transition-colors capitalize ${
                typeFilter === t ? 'text-gray-100' : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              <span className={`px-1.5 py-0.5 rounded text-xs ${TYPE_COLORS[t] || 'bg-gray-700 text-gray-300'}`}>
                {t}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Footer */}
      <div className="mt-auto px-4 py-3 border-t border-gray-800">
        <p className="text-xs text-gray-600">Memoria v0.1</p>
      </div>
    </>
  )

  return (
    <div className="flex h-screen overflow-hidden bg-gray-950">

      {/* ── Desktop sidebar (always visible on md+) ── */}
      <aside className="hidden md:flex w-56 flex-shrink-0 bg-gray-900 border-r border-gray-800 flex-col">
        <SidebarContent />
      </aside>

      {/* ── Mobile sidebar (slide-in drawer) ── */}
      {sidebarOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 z-40 md:hidden"
            onClick={() => setSidebarOpen(false)}
          />
          {/* Drawer */}
          <aside className="fixed inset-y-0 left-0 w-72 bg-gray-900 border-r border-gray-800 flex flex-col z-50 md:hidden">
            <SidebarContent />
          </aside>
        </>
      )}

      {/* ── Main content ── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Mobile top bar */}
        <div className="md:hidden flex items-center gap-3 px-4 py-3 border-b border-gray-800 bg-gray-900">
          <button
            onClick={() => setSidebarOpen(true)}
            className="text-gray-400 hover:text-gray-200 transition-colors"
          >
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2">
            <Layers size={16} className="text-indigo-400" />
            <span className="text-white font-semibold text-sm tracking-tight">Memoria</span>
          </div>
          <span className="ml-auto text-xs text-gray-500 capitalize">{page}</span>
        </div>

        <main className="flex-1 overflow-hidden">
          {page === 'wiki' && <WikiPage profile={activeProfile} typeFilter={typeFilter} />}
          {page === 'briefings' && <BriefingsPage profile={activeProfile} />}
          {page === 'secrets' && <SecretsPage profile={activeProfile} />}
          {page === 'soul' && <SoulPage profile={activeProfile} caps={caps} />}
        </main>
      </div>

      {/* Close profile menu on outside click */}
      {profileMenuOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setProfileMenuOpen(false)} />
      )}
    </div>
  )
}
