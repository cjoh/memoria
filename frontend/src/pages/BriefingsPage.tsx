import { useState, useEffect } from 'react'
import { api, type Briefing } from '../api'
import { Calendar, ChevronLeft, Clock } from 'lucide-react'
import MarkdownIt from 'markdown-it'

const md = new MarkdownIt({ html: false, linkify: true, typographer: true })

function formatDate(iso: string) {
  try {
    const [y, m, d] = iso.split('-')
    return new Date(+y, +m - 1, +d).toLocaleDateString('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
    })
  } catch { return iso }
}

function formatTime(stem: string) {
  // stem format: YYYY-MM-DD-HH or YYYY-MM-DD-HH-MM
  const parts = stem.split('-')
  if (parts.length >= 4) {
    const hour = parseInt(parts[3])
    const ampm = hour >= 12 ? 'PM' : 'AM'
    const h = hour % 12 || 12
    return `${h}:00 ${ampm}`
  }
  return ''
}

interface Props {
  profile: string
}

export default function BriefingsPage({ profile }: Props) {
  const [dates, setDates] = useState<string[]>([])
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [briefings, setBriefings] = useState<Briefing[]>([])
  const [selectedBriefing, setSelectedBriefing] = useState<Briefing | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    api.briefings.calendar(profile)
      .then(d => {
        setDates(d)
        if (d.length > 0) {
          setSelectedDate(d[0])
        }
      })
      .finally(() => setLoading(false))
    setSelectedBriefing(null)
  }, [profile])

  useEffect(() => {
    if (!selectedDate) return
    api.briefings.forDate(profile, selectedDate).then(b => {
      setBriefings(b)
      if (b.length > 0) setSelectedBriefing(b[0])
      else setSelectedBriefing(null)
    })
  }, [profile, selectedDate])

  return (
    <div className="flex h-full">
      {/* Date list */}
      <div className={`${selectedBriefing ? 'hidden md:flex' : 'flex'} flex-col w-full md:w-64 flex-shrink-0 border-r border-gray-800`}>
        <div className="px-4 py-4 border-b border-gray-800">
          <h1 className="text-lg font-semibold text-white flex items-center gap-2">
            <Calendar size={18} className="text-indigo-400" />
            Briefings
          </h1>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 text-center text-gray-500 text-sm">Loading...</div>
          ) : dates.length === 0 ? (
            <div className="p-6 text-center text-gray-500 text-sm">No briefings yet.</div>
          ) : (
            dates.map(date => (
              <button
                key={date}
                onClick={() => setSelectedDate(date)}
                className={`w-full text-left px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/50 transition-colors ${selectedDate === date ? 'bg-gray-800' : ''}`}
              >
                <p className={`text-sm font-medium ${selectedDate === date ? 'text-indigo-300' : 'text-gray-200'}`}>
                  {formatDate(date)}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">{date}</p>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Briefing list for selected date */}
      {selectedDate && !selectedBriefing && briefings.length > 1 && (
        <div className="flex flex-col w-full md:w-56 flex-shrink-0 border-r border-gray-800">
          <div className="px-4 py-4 border-b border-gray-800">
            <p className="text-sm font-medium text-gray-300">{formatDate(selectedDate)}</p>
          </div>
          <div className="flex-1 overflow-y-auto">
            {briefings.map(b => (
              <button
                key={b.filename}
                onClick={() => setSelectedBriefing(b)}
                className="w-full text-left px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/50 transition-colors"
              >
                <p className="text-sm text-gray-200 flex items-center gap-2">
                  <Clock size={12} className="text-gray-500" />
                  {formatTime(b.stem) || b.title}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Briefing content */}
      {selectedBriefing ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-800 flex items-center gap-3">
            <button
              onClick={() => setSelectedBriefing(null)}
              className="md:hidden text-gray-400 hover:text-gray-200"
            >
              <ChevronLeft size={18} />
            </button>
            <div>
              <h2 className="text-lg font-semibold text-white">{selectedDate ? formatDate(selectedDate) : ''}</h2>
              {formatTime(selectedBriefing.stem) && (
                <p className="text-sm text-gray-500 flex items-center gap-1 mt-0.5">
                  <Clock size={12} /> {formatTime(selectedBriefing.stem)}
                </p>
              )}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-6">
            <div
              className="prose-dark max-w-2xl"
              dangerouslySetInnerHTML={{ __html: md.render(selectedBriefing.content || '_Empty briefing._') }}
            />
          </div>
        </div>
      ) : (
        <div className="hidden md:flex flex-1 items-center justify-center text-gray-600 text-sm">
          {dates.length === 0 ? 'No briefings have been generated yet.' : 'Select a date to read the briefing.'}
        </div>
      )}
    </div>
  )
}
