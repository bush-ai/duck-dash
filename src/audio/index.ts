import songUrl from '../assets/audio/game-song.mp3?url'
import { RaceAudio } from './race-audio'
import { loadSound } from './sound-settings'

export const initialSound = loadSound(() => window.localStorage)

export const raceAudio = new RaceAudio({
  loadSong: async () => {
    const response = await fetch(songUrl)
    if (!response.ok) throw new Error('Song unavailable: ' + response.status)
    // An offline context can decode before the first click, when a normal one isn't allowed to run.
    return new OfflineAudioContext(2, 1, 44_100).decodeAudioData(await response.arrayBuffer())
  },
  createContext: () => new AudioContext(),
  now: () => performance.now(),
}, initialSound)
