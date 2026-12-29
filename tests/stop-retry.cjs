// Run with node tests/stop-retry.cjs. Optionally pass an unpacked plugin directory.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = process.argv[2] || path.join(__dirname, '..')
const source = fs.readFileSync(path.join(root, 'scripts/main.js'), 'utf8')
let now = 100000, stored = null, overlay = [], jobs = 0
const methods = {
  'store.get': () => ({value: stored}),
  'store.set': a => { stored = a.value },
  'view.get': () => ({viewportWidth:1050, viewportHeight:600, docWidth:1050,
    docHeight:600, panX:0, panY:0, rotationDeg:0, docToScreenScale:1}),
  'stroke.latest': () => ({seq:0}),
  'stroke.poll': () => ({latest:0, events:[]}),
  'overlay.set': a => { overlay = a.commands },
  'overlay.clear': () => { overlay = [] },
  'jobs.afterScript': () => ({jobId:'j'+(++jobs)}),
  'jobs.cancel': () => true
}
function deliver(ui20, ticket25) {
  const context = {Date: class extends Date {static now(){return now}},
    host: {invoke(method, args) {
      return JSON.stringify({ok:true,value:methods[method](args)})
    }}}
  vm.runInNewContext(source, context)
  context.tick({ui20,ticket25})
  return overlay.length
}
const ticket = now
const started = deliver('show', ticket)
assert.ok(started > 0)
now += 200
const stopped = deliver('hide')
assert.equal(stopped,0)
const stopTime = now, idle = stored, scheduled = jobs
now += 400
const retried = deliver('show', ticket)
console.log('show, hide, stale show:',started,stopped,retried)
assert.equal(retried,0,'stale show must not redraw the overlay')
assert.equal(deliver('show',stopTime),0)
assert.equal(deliver('hunt',ticket),0)
assert.equal(stored,idle)
assert.equal(jobs,scheduled)
const fresh = now
assert.ok(deliver('show',fresh)>0)
const active = stored
now += 100
deliver('show',fresh)
deliver('show',ticket)
assert.equal(stored,active)
console.log('Fresh start and duplicate suppression passed')
