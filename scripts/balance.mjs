// Simulates full races with the real race engine and the live JSON files.
// Run from duck-dash/: npm.cmd run balance            (2,000 races per row)
//                      npm.cmd run balance -- 500     (fewer races)
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const races = Number(process.argv[2] ?? 2000)
const paces = [40, 55, 67, 70, 80]
const extraPaces = { casual: [35, 45] }

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { validateRaceData, PLAYER_ID } = await server.ssrLoadModule('/src/race/data.ts')
const { Race } = await server.ssrLoadModule('/src/race/race.ts')
const json = file => JSON.parse(readFileSync(new URL('../public/data/' + file, import.meta.url), 'utf8'))
const data = validateRaceData(json('stories.json'), json('opponents.json'))

const percent = value => (100 * value).toFixed(0) + '%'
const quantile = (list, q) => [...list].sort((a, b) => a - b)[Math.floor(q * (list.length - 1))]

for (const difficulty of ['casual', 'challengers', 'cdl']) {
  const rows = []
  const finishes = new Map()
  const fastest = []
  const tierPaces = [...paces, ...extraPaces[difficulty] ?? []].sort((a, b) => a - b)
  for (const pace of tierPaces) {
    const places = [0, 0, 0, 0, 0]
    const nearest = []
    for (let seed = 0; seed < races; seed++) {
      const race = new Race(data, difficulty, seed, 0)
      const { text } = race.story
      // The player finishes at exactly this WPM, so every row meets the same rivals in the same races.
      for (let i = 0; i < text.length; i++) {
        race.input({ kind: 'character', value: text[i] }, 3000 + 12_000 * (i + 1) / pace)
      }
      race.completeStandings()
      const { racers } = race.snapshot(1e9)
      const player = racers.find(r => r.id === PLAYER_ID)
      const rivals = racers.filter(r => r !== player)
      places[player.place - 1]++
      nearest.push(Math.min(...rivals.map(r => Math.abs(r.finishMs - player.finishMs))) / 1000)
      if (pace !== tierPaces[0]) continue
      fastest.push(Math.max(...rivals.map(r => r.averageWpm)))
      for (const { name, averageWpm } of rivals) finishes.set(name, [...finishes.get(name) ?? [], averageWpm])
    }
    const share = places.map(count => percent(count / races))
    let median = 0
    for (let total = 0; total < races / 2; median++) total += places[median]
    rows.push({
      'player WPM': pace, win: share[0], '2nd': share[1], '3rd': share[2], '4th': share[3], last: share[4],
      'typical place': median,
      'nearest rival': quantile(nearest, 0.5).toFixed(1) + 's',
      '9 in 10 within': quantile(nearest, 0.9).toFixed(1) + 's',
    })
  }
  console.log('\n' + difficulty.toUpperCase() + ' · ' + races + ' races per row')
  console.table(rows)
  const spread = list => [0.05, 0.5, 0.95].map(q => quantile(list, q).toFixed(0)).join(' / ') + ', max ' + Math.max(...list).toFixed(0)
  console.log('Finish WPM, slow / typical / fast (5%, 50%, 95%)')
  for (const { name, wpmMin, wpmMax } of data.opponents.filter(o => finishes.has(o.name))) {
    console.log('  ' + name.padEnd(9) + ' base ' + wpmMin + '–' + wpmMax + ' → ' + spread(finishes.get(name)))
  }
  console.log('  Fastest rival each race → ' + spread(fastest))
}
await server.close()
