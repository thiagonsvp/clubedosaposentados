import { useEffect, useRef, useState } from 'react'
import type { MatchView } from '../supabase/functions/_shared/game/view.ts'

const SOUND_KEY = 'buraco.sound'
let audio: AudioContext | null = null

function unlockAudio() {
  if (!window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume().catch(() => {})
}

export const prepareGameAudio = unlockAudio

function cardStroke(context: AudioContext, at: number, volume: number) {
  const duration = .085
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length)

  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const gain = context.createGain()
  source.buffer = buffer
  filter.type = 'bandpass'
  filter.frequency.value = 1500
  filter.Q.value = .7
  gain.gain.setValueAtTime(.001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + .012)
  gain.gain.exponentialRampToValueAtTime(.001, at + duration)
  source.connect(filter).connect(gain).connect(context.destination)
  source.start(at)
  source.stop(at + duration)
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
}

function playCard() {
  if (audio?.state !== 'running') return
  const at = audio.currentTime + .01
  cardStroke(audio, at, .16)
  cardStroke(audio, at + .045, .09)
}

function playTurn() {
  if (audio?.state !== 'running') return
  const context = audio
  const at = context.currentTime + .01
  cardStroke(context, at, .22)
  cardStroke(context, at + .1, .22)
  for (const [delay, pitch] of [[.08, 660], [.2, 880]]) {
    const tone = context.createOscillator()
    const gain = context.createGain()
    tone.type = 'triangle'
    tone.frequency.setValueAtTime(pitch, at + delay)
    tone.frequency.exponentialRampToValueAtTime(pitch * .85, at + delay + .18)
    gain.gain.setValueAtTime(.001, at + delay)
    gain.gain.exponentialRampToValueAtTime(.08, at + delay + .015)
    gain.gain.exponentialRampToValueAtTime(.001, at + delay + .2)
    tone.connect(gain).connect(context.destination)
    tone.start(at + delay)
    tone.stop(at + delay + .2)
    tone.onended = () => { tone.disconnect(); gain.disconnect() }
  }
}

export function playChatNotice() {
  if (audio?.state !== 'running') return
  const context = audio
  const at = context.currentTime + .01
  for (const [delay, pitch] of [[0, 740], [.12, 980]]) {
    const tone = context.createOscillator()
    const gain = context.createGain()
    tone.type = 'sine'
    tone.frequency.setValueAtTime(pitch, at + delay)
    gain.gain.setValueAtTime(.001, at + delay)
    gain.gain.exponentialRampToValueAtTime(.055, at + delay + .018)
    gain.gain.exponentialRampToValueAtTime(.001, at + delay + .17)
    tone.connect(gain).connect(context.destination)
    tone.start(at + delay)
    tone.stop(at + delay + .17)
    tone.onended = () => { tone.disconnect(); gain.disconnect() }
  }
}

function gameFingerprint(match: MatchView) {
  return JSON.stringify([
    match.roundNumber, match.status, match.lastMove, match.turn, match.phase,
    match.handCounts, match.stockCount, match.discard,
    match.melds.map((team) => team.map((meld) => meld.cards)),
  ])
}

export function useGameSounds(version: number, match: MatchView, myTurn: boolean) {
  const [soundEnabled, updateSoundEnabled] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off')
  const previous = useRef<{ version: number; fingerprint: string; myTurn: boolean } | null>(null)
  const fingerprint = gameFingerprint(match)

  useEffect(() => {
    if (!soundEnabled) return
    unlockAudio()
    const onGesture = () => unlockAudio()
    window.addEventListener('pointerdown', onGesture, { capture: true })
    window.addEventListener('keydown', onGesture, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', onGesture, { capture: true })
      window.removeEventListener('keydown', onGesture, { capture: true })
    }
  }, [soundEnabled])

  useEffect(() => {
    const next = { version, fingerprint, myTurn }
    const before = previous.current
    previous.current = next
    if (!before || before.version === version || !soundEnabled) return
    if (match.lastMove && before.fingerprint !== fingerprint) playCard()
    if (myTurn && !before.myTurn && match.status === 'playing') playTurn()
  }, [version, fingerprint, myTurn, match.lastMove, match.status, soundEnabled])

  function setSoundEnabled(enabled: boolean) {
    updateSoundEnabled(enabled)
    localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off')
    if (enabled) unlockAudio()
  }

  return { soundEnabled, setSoundEnabled }
}
