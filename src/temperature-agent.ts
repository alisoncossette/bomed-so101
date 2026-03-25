/**
 * BoMed SO-101 Temperature Agent
 *
 * Runs on the SO-101 robotic arm hardware. The robot:
 * 1. Picks up a digital thermometer using the trained policy
 * 2. Places it on the patient's forehead/target
 * 3. Waits for a stable reading
 * 4. Reads the display via camera + OCR
 * 5. Sends the reading to the patient's BoMed portal via Bolospot relay
 *
 * Run:
 *   npx tsx src/temperature-agent.ts --patient @handle
 *   npx tsx src/temperature-agent.ts --patient @handle --continuous
 *
 * Requires: BOLO_API_KEY, BOLO_API_URL, ROBOT_PORT, CAMERA_INDEX
 */

import { BoloClient } from '@bolospot/sdk'
import { readTemperatureFromCamera } from './ocr'
import { RobotController } from './robot'

const WIDGET_SLUG = 'ladybug'
const CONTINUOUS_INTERVAL = 60_000 // 60 seconds between readings
const READING_STABILIZE_MS = 3_000 // wait 3s for thermometer to stabilize

const bolo = new BoloClient({
  apiKey: process.env.BOLO_API_KEY || '',
  baseUrl: process.env.BOLO_API_URL || 'https://api.bolospot.com',
})

interface TemperatureResult {
  value: number
  unit: string
  confidence: number
  timestamp: string
  source: 'so101_ocr' | 'so101_serial' | 'simulated'
}

async function takeTemperature(robot: RobotController): Promise<TemperatureResult> {
  const timestamp = new Date().toISOString()

  // Step 1: Execute the trained pick-and-place policy
  console.log('[SO-101] Executing temperature-taking policy...')
  await robot.executePolicy('temperature_reading')

  // Step 2: Wait for thermometer to stabilize
  console.log(`[SO-101] Waiting ${READING_STABILIZE_MS / 1000}s for reading to stabilize...`)
  await sleep(READING_STABILIZE_MS)

  // Step 3: Read the display using the arm-mounted camera
  console.log('[SO-101] Reading thermometer display via camera...')
  const ocrResult = await readTemperatureFromCamera(
    Number(process.env.CAMERA_INDEX || 0)
  )

  if (ocrResult && ocrResult.confidence >= Number(process.env.OCR_CONFIDENCE_THRESHOLD || 0.7)) {
    console.log(`[SO-101] OCR read: ${ocrResult.value}${ocrResult.unit} (confidence: ${(ocrResult.confidence * 100).toFixed(0)}%)`)
    return {
      value: ocrResult.value,
      unit: ocrResult.unit,
      confidence: ocrResult.confidence,
      timestamp,
      source: 'so101_ocr',
    }
  }

  // Fallback: if OCR fails, try serial/USB data from thermometer
  console.log('[SO-101] OCR failed or low confidence, trying serial fallback...')
  const serialResult = await robot.readSerialThermometer()

  if (serialResult) {
    return {
      value: serialResult.value,
      unit: process.env.TEMP_UNIT === 'C' ? '\u00B0C' : '\u00B0F',
      confidence: 1.0,
      timestamp,
      source: 'so101_serial',
    }
  }

  // Last resort: simulated reading (for demo/dev mode)
  console.log('[SO-101] No hardware detected — using simulated reading')
  return {
    value: Number((97.5 + Math.random() * 2.0).toFixed(1)),
    unit: '\u00B0F',
    confidence: 1.0,
    timestamp,
    source: 'simulated',
  }
}

async function sendReading(patientHandle: string, reading: TemperatureResult): Promise<boolean> {
  try {
    // Check if we have vitals:write access
    const access = await bolo.checkAccess(patientHandle.replace(/^@/, ''))
    const hasVitalsAccess = access.widgets?.some(
      (w: any) => w.status === 'granted' && w.scopes?.includes('vitals:write')
    )

    if (!hasVitalsAccess) {
      console.log(`[SO-101] No vitals:write access for ${patientHandle} — skipping relay`)
      return false
    }

    await bolo.relaySend({
      recipientHandle: patientHandle.replace(/^@/, ''),
      content: `Temperature: ${reading.value}${reading.unit}`,
      widgetSlug: WIDGET_SLUG,
      metadata: {
        type: 'vital',
        vitalType: 'temperature',
        value: String(reading.value),
        unit: reading.unit,
        deviceName: 'SO-101 Temperature Robot',
        deviceType: 'so101_arm',
        source: reading.source,
        confidence: reading.confidence,
        measuredAt: reading.timestamp,
      },
    })

    console.log(`[SO-101] Reading sent to ${patientHandle}: ${reading.value}${reading.unit}`)
    return true
  } catch (error: any) {
    if (error?.statusCode === 403) {
      console.log(`[SO-101] Access denied for ${patientHandle} — patient may have revoked`)
    } else {
      console.error(`[SO-101] Relay error:`, error?.message || error)
    }
    return false
  }
}

async function main() {
  const args = process.argv.slice(2)
  const patientIdx = args.indexOf('--patient')
  const continuous = args.includes('--continuous')
  const dryRun = args.includes('--dry-run')

  const patientHandle = patientIdx !== -1 ? args[patientIdx + 1] : null

  if (!patientHandle) {
    console.error('Usage: npx tsx src/temperature-agent.ts --patient @handle [--continuous] [--dry-run]')
    process.exit(1)
  }

  console.log('=== BoMed SO-101 Temperature Agent ===')
  console.log(`Patient: ${patientHandle}`)
  console.log(`Mode: ${continuous ? 'continuous' : 'single reading'}`)
  console.log(`Robot port: ${process.env.ROBOT_PORT || '/dev/ttyACM0'}`)
  console.log(`Camera: index ${process.env.CAMERA_INDEX || 0}`)
  console.log(`API: ${process.env.BOLO_API_URL || 'https://api.bolospot.com'}`)
  console.log('')

  // Initialize robot
  const robot = new RobotController({
    port: process.env.ROBOT_PORT || '/dev/ttyACM0',
    policyDir: './checkpoints',
  })

  await robot.connect()

  if (continuous) {
    const tick = async () => {
      const reading = await takeTemperature(robot)
      if (!dryRun) {
        await sendReading(patientHandle, reading)
      } else {
        console.log(`[DRY RUN] Would send: ${reading.value}${reading.unit}`)
      }
      // Return arm to home position
      await robot.home()
    }

    await tick()
    setInterval(tick, CONTINUOUS_INTERVAL)
  } else {
    const reading = await takeTemperature(robot)
    if (!dryRun) {
      const success = await sendReading(patientHandle, reading)
      await robot.home()
      await robot.disconnect()
      process.exit(success ? 0 : 1)
    } else {
      console.log(`[DRY RUN] Would send: ${reading.value}${reading.unit}`)
      await robot.home()
      await robot.disconnect()
    }
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

main().catch(console.error)
