/**
 * Robot controller for the SO-101 arm
 *
 * Wraps communication with the SO-101 follower arm over serial (Feetech STS-3215).
 * In production, this interfaces with the training framework's inference server.
 * In dev/demo mode, it simulates the arm movements.
 */

interface RobotConfig {
  port: string
  policyDir: string
}

interface SerialReading {
  value: number
}

export class RobotController {
  private config: RobotConfig
  private connected = false
  private simulated = false

  constructor(config: RobotConfig) {
    this.config = config
  }

  /**
   * Connect to the SO-101 follower arm via serial port.
   * Falls back to simulated mode if hardware isn't available.
   */
  async connect(): Promise<void> {
    try {
      const fs = await import('fs')

      // Check if the serial port exists (Linux/Mac)
      if (!fs.existsSync(this.config.port)) {
        console.log(`[Robot] Port ${this.config.port} not found — running in simulated mode`)
        this.simulated = true
        this.connected = true
        return
      }

      // In production: open serial connection to Feetech bus
      // For now, we verify the port exists and mark as connected
      console.log(`[Robot] Connected to SO-101 on ${this.config.port}`)
      this.connected = true
    } catch {
      console.log('[Robot] Hardware not available — running in simulated mode')
      this.simulated = true
      this.connected = true
    }
  }

  /**
   * Execute a trained policy by name.
   *
   * This calls the inference server (or runs the policy checkpoint directly)
   * to perform the learned manipulation task.
   *
   * Supported policies:
   * - "temperature_reading": Pick up thermometer → place on target → hold
   * - "return_thermometer": Return thermometer to cradle
   */
  async executePolicy(policyName: string): Promise<void> {
    if (!this.connected) throw new Error('Robot not connected')

    if (this.simulated) {
      console.log(`[Robot] (simulated) Executing policy: ${policyName}`)
      // Simulate the time it takes to execute
      await sleep(2000)
      return
    }

    // Production: call the inference server
    // The inference server runs the trained ACT/diffusion checkpoint
    // and sends motor commands to the follower arm in real time.
    //
    // With the user's preferred training platform, the inference server
    // is started separately and we call it over HTTP.
    try {
      const { execSync } = await import('child_process')

      const checkpointPath = `${this.config.policyDir}/${policyName}`
      const fs = await import('fs')

      if (!fs.existsSync(checkpointPath)) {
        console.log(`[Robot] No checkpoint at ${checkpointPath} — using simulated execution`)
        await sleep(2000)
        return
      }

      // Execute the policy via the training framework's CLI
      execSync(
        `python3 -c "
from so101_inference import load_policy, run_episode
policy = load_policy('${checkpointPath}')
run_episode(policy, port='${this.config.port}')
"`,
        { timeout: 30000, stdio: 'inherit' }
      )
    } catch (error) {
      console.error(`[Robot] Policy execution failed:`, error)
      // Don't throw — let the agent continue with OCR attempt
    }
  }

  /**
   * Read temperature from a USB/serial-connected digital thermometer.
   * Returns null if no serial thermometer is connected.
   */
  async readSerialThermometer(): Promise<SerialReading | null> {
    if (this.simulated) return null

    try {
      const { execSync } = await import('child_process')

      // Try to read from a serial thermometer device
      // Many medical-grade digital thermometers expose readings over USB serial
      const output = execSync(
        `python3 -c "
import serial, json, sys
# Common USB thermometer ports
ports = ['/dev/ttyUSB1', '/dev/ttyACM1']
for p in ports:
    try:
        ser = serial.Serial(p, 9600, timeout=2)
        line = ser.readline().decode().strip()
        ser.close()
        if line:
            val = float(line.replace('F','').replace('C','').strip())
            print(json.dumps({'value': val}))
            sys.exit(0)
    except: pass
sys.exit(1)
"`,
        { timeout: 5000 }
      ).toString()

      return JSON.parse(output)
    } catch {
      return null
    }
  }

  /** Move the arm to its home/rest position. */
  async home(): Promise<void> {
    if (!this.connected) return

    if (this.simulated) {
      console.log('[Robot] (simulated) Returning to home position')
      await sleep(500)
      return
    }

    try {
      const { execSync } = await import('child_process')
      execSync(
        `python3 -c "
from so101_inference import move_to_home
move_to_home(port='${this.config.port}')
"`,
        { timeout: 10000, stdio: 'inherit' }
      )
    } catch {
      console.log('[Robot] Failed to return home — may need manual reset')
    }
  }

  /** Disconnect from the arm. */
  async disconnect(): Promise<void> {
    this.connected = false
    console.log('[Robot] Disconnected')
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
