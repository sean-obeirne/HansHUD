import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { boot, bootBrowser, setStatus } from './app.ts'

const inEvenApp = typeof (window as any).flutter_inappwebview !== 'undefined'

const start = inEvenApp
  ? waitForEvenAppBridge().then(boot)
  : // Outside the Even app (or the simulator) the bridge may never appear.
    Promise.race([
      waitForEvenAppBridge().then(b => async () => {
        // A bridge object can exist in a plain browser too; with no glasses host, use the preview.
        if (!(await boot(b, false))) await bootBrowser()
      }),
      new Promise<() => Promise<void>>(r => setTimeout(() => r(bootBrowser), 2500)),
    ]).then(f => f())

start.catch(err => {
  console.error(err)
  setStatus(`Error: ${(err as Error).message}`)
})
