import { useEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../supabase/functions/_shared/table/table.ts'
import type { TableView } from '../supabase/functions/_shared/server/store.ts'
import { playChatNotice, prepareGameAudio } from './useGameSounds.ts'

function readSeen(key: string): number {
  const value = Number(localStorage.getItem(key))
  return Number.isSafeInteger(value) && value >= 0 ? value : 0
}

export function useChatNotifications(view: TableView, me: string, open: boolean, soundEnabled: boolean) {
  const key = `buraco.chatSeen.${view.id}.${me}`
  const messages = view.chat ?? []
  const newest = messages.at(-1)?.seq ?? 0
  const latestIncoming = [...messages].reverse().find((message) => message.playerId !== me)
  const [seen, setSeen] = useState(() => readSeen(key))
  const [notice, setNotice] = useState<ChatMessage | null>(null)
  const previousIncoming = useRef(latestIncoming?.seq ?? 0)

  useEffect(() => {
    setSeen(readSeen(key))
    previousIncoming.current = latestIncoming?.seq ?? 0
  }, [key])
  useEffect(() => {
    if (!open) return
    setSeen(newest)
    localStorage.setItem(key, String(newest))
    setNotice(null)
  }, [key, newest, open])

  useEffect(() => {
    const seq = latestIncoming?.seq ?? 0
    if (latestIncoming && seq > previousIncoming.current && !open) {
      setNotice(latestIncoming)
      if (soundEnabled) playChatNotice()
    }
    previousIncoming.current = seq
  }, [latestIncoming?.seq, open, soundEnabled])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 5_000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!soundEnabled) return
    prepareGameAudio()
    window.addEventListener('pointerdown', prepareGameAudio, { capture: true })
    window.addEventListener('keydown', prepareGameAudio, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', prepareGameAudio, { capture: true })
      window.removeEventListener('keydown', prepareGameAudio, { capture: true })
    }
  }, [soundEnabled])

  const unread = messages.filter((message) => message.seq > seen && message.playerId !== me).length
  return { unread, notice }
}
