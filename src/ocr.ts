/**
 * OCR module for reading thermometer displays
 *
 * Uses the SO-101's arm-mounted camera to capture the thermometer screen,
 * then extracts the temperature value via Tesseract OCR.
 */

import Tesseract from 'tesseract.js'

interface OCRResult {
  value: number
  unit: string
  confidence: number
  raw: string
}

// Regex patterns for temperature readings on digital thermometers
const TEMP_PATTERNS = [
  /(\d{2,3}\.?\d?)\s*°?\s*([FCfc])/,  // "98.6°F" or "98.6 F"
  /(\d{2,3}\.?\d?)/,                    // bare number like "98.6"
]

/**
 * Capture a frame from the arm-mounted camera and OCR the thermometer display.
 *
 * In production this reads from the camera at the given index.
 * Falls back to null if no camera or OCR fails.
 */
export async function readTemperatureFromCamera(
  cameraIndex: number
): Promise<OCRResult | null> {
  try {
    // Capture frame from camera
    const frame = await captureFrame(cameraIndex)
    if (!frame) return null

    // Run OCR on the captured frame
    const { data } = await Tesseract.recognize(frame, 'eng', {
      logger: () => {}, // suppress progress logs
    })

    const text = data.text.trim()
    console.log(`[OCR] Raw text: "${text}" (confidence: ${data.confidence}%)`)

    // Try to extract temperature from OCR text
    return parseTemperature(text, data.confidence / 100)
  } catch (error) {
    console.error('[OCR] Failed:', error)
    return null
  }
}

/**
 * Parse a temperature value from OCR text output.
 */
export function parseTemperature(text: string, confidence: number): OCRResult | null {
  for (const pattern of TEMP_PATTERNS) {
    const match = text.match(pattern)
    if (!match) continue

    const value = parseFloat(match[1])
    const unitChar = match[2]?.toUpperCase()

    // Sanity check the value range
    const unit = process.env.TEMP_UNIT === 'C' ? '°C' : '°F'

    if (unit === '°F' && (value < 90 || value > 110)) continue
    if (unit === '°C' && (value < 32 || value > 43)) continue

    return {
      value,
      unit: unitChar ? `°${unitChar}` : unit,
      confidence,
      raw: text,
    }
  }

  return null
}

/**
 * Capture a single frame from an OpenCV camera.
 *
 * This is a placeholder — in production, this uses the robot's camera SDK
 * or a child process calling a Python OpenCV capture script.
 */
async function captureFrame(cameraIndex: number): Promise<Buffer | null> {
  try {
    // Shell out to Python to capture a frame since node doesn't have native OpenCV
    const { execSync } = await import('child_process')
    const outPath = `/tmp/so101_frame_${Date.now()}.jpg`

    execSync(
      `python3 -c "
import cv2, sys
cap = cv2.VideoCapture(${cameraIndex})
ret, frame = cap.read()
cap.release()
if ret:
    cv2.imwrite('${outPath}', frame)
    sys.exit(0)
sys.exit(1)
"`,
      { timeout: 5000 }
    )

    const fs = await import('fs')
    const buffer = fs.readFileSync(outPath)
    fs.unlinkSync(outPath) // clean up
    return buffer
  } catch {
    console.log('[OCR] Camera capture failed — no camera available')
    return null
  }
}
