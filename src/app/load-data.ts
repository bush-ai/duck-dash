import { validateRaceData } from '../race/data'

async function readJson(file: string, signal: AbortSignal): Promise<unknown> {
  try {
    const response = await fetch(import.meta.env.BASE_URL + 'data/' + file, { cache: 'no-cache', signal })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    return await response.json()
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(file + ': check that this file is present and contains valid JSON. ' + detail)
  }
}

export async function loadRaceData(signal: AbortSignal) {
  const [stories, opponents] = await Promise.all([
    readJson('stories.json', signal), readJson('opponents.json', signal),
  ])
  return validateRaceData(stories, opponents)
}
