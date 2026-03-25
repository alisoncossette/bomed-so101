/**
 * OCR Calibration Script
 *
 * Point the SO-101's arm-mounted camera at the thermometer display
 * and verify OCR can read the temperature correctly.
 *
 * Run: npx tsx scripts/calibrate-ocr.ts
 */

import { readTemperatureFromCamera, parseTemperature } from '../src/ocr'

async function main() {
  const cameraIndex = Number(process.env.CAMERA_INDEX || 0)

  console.log('=== OCR Calibration ===')
  console.log(`Camera index: ${cameraIndex}`)
  console.log(`Temp unit: ${process.env.TEMP_UNIT || 'F'}`)
  console.log(`Confidence threshold: ${process.env.OCR_CONFIDENCE_THRESHOLD || 0.7}`)
  console.log('')
  console.log('Position the thermometer display in view of the camera.')
  console.log('Taking 5 readings...\n')

  const results = []

  for (let i = 1; i <= 5; i++) {
    console.log(`--- Reading ${i}/5 ---`)
    const result = await readTemperatureFromCamera(cameraIndex)

    if (result) {
      console.log(`  Value: ${result.value}${result.unit}`)
      console.log(`  Confidence: ${(result.confidence * 100).toFixed(0)}%`)
      console.log(`  Raw OCR: "${result.raw}"`)
      results.push(result)
    } else {
      console.log('  Failed to read')
    }

    console.log('')

    // Wait between readings
    if (i < 5) await new Promise((r) => setTimeout(r, 2000))
  }

  // Summary
  const successRate = results.length / 5
  const avgConfidence = results.length > 0
    ? results.reduce((sum, r) => sum + r.confidence, 0) / results.length
    : 0

  console.log('=== Results ===')
  console.log(`Success rate: ${results.length}/5 (${(successRate * 100).toFixed(0)}%)`)
  console.log(`Avg confidence: ${(avgConfidence * 100).toFixed(0)}%`)

  if (successRate >= 0.8 && avgConfidence >= 0.7) {
    console.log('\nOCR is calibrated and ready.')
  } else if (successRate >= 0.4) {
    console.log('\nOCR is marginal. Try:')
    console.log('  - Better lighting on the thermometer display')
    console.log('  - Adjusting camera angle/distance')
    console.log('  - Using a thermometer with a larger, higher-contrast display')
  } else {
    console.log('\nOCR is not working reliably. Consider:')
    console.log('  - Using a USB/Bluetooth thermometer with serial data output')
    console.log('  - Checking that the camera is properly connected')
    console.log('  - Adjusting CAMERA_INDEX if you have multiple cameras')
  }
}

main().catch(console.error)
