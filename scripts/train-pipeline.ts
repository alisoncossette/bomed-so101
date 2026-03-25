/**
 * Training pipeline helper for SO-101 temperature task
 *
 * This script automates the training workflow using your preferred platform.
 * It handles dataset management and kicks off training.
 *
 * Steps:
 *   1. Verify recorded episodes exist
 *   2. Push dataset to Hugging Face (if not already there)
 *   3. Start training via the platform CLI
 *   4. Monitor training progress
 *
 * Run: npx tsx scripts/train-pipeline.ts
 */

import { execSync, spawn } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'

const DATASET_DIR = path.resolve('./datasets')
const OUTPUT_DIR = path.resolve('./checkpoints/temperature_reading')
const MIN_EPISODES = 20

interface TrainConfig {
  datasetPath: string
  outputDir: string
  policyType: 'act' | 'diffusion'
  steps: number
  device: 'cuda' | 'cpu'
}

const DEFAULT_CONFIG: TrainConfig = {
  datasetPath: DATASET_DIR,
  outputDir: OUTPUT_DIR,
  policyType: 'act',
  steps: 300_000,
  device: 'cuda',
}

function countEpisodes(datasetDir: string): number {
  if (!fs.existsSync(datasetDir)) return 0
  const files = fs.readdirSync(datasetDir)
  // Count parquet files (each episode = one parquet + video files)
  return files.filter((f) => f.endsWith('.parquet')).length
}

function printStatus(config: TrainConfig) {
  console.log('=== SO-101 Training Pipeline ===')
  console.log('')
  console.log('Config:')
  console.log(`  Dataset:     ${config.datasetPath}`)
  console.log(`  Output:      ${config.outputDir}`)
  console.log(`  Policy:      ${config.policyType.toUpperCase()}`)
  console.log(`  Steps:       ${config.steps.toLocaleString()}`)
  console.log(`  Device:      ${config.device}`)
  console.log('')
}

async function main() {
  const args = process.argv.slice(2)
  const config: TrainConfig = { ...DEFAULT_CONFIG }

  // Parse CLI overrides
  const stepsIdx = args.indexOf('--steps')
  if (stepsIdx !== -1) config.steps = Number(args[stepsIdx + 1])

  const policyIdx = args.indexOf('--policy')
  if (policyIdx !== -1) config.policyType = args[policyIdx + 1] as TrainConfig['policyType']

  if (args.includes('--cpu')) config.device = 'cpu'

  printStatus(config)

  // Check dataset
  const episodes = countEpisodes(config.datasetPath)
  console.log(`Found ${episodes} recorded episodes`)

  if (episodes === 0) {
    console.log('')
    console.log('No episodes found! Record demonstrations first:')
    console.log('')
    console.log('  1. Set up your SO-101 leader + follower arms')
    console.log('  2. Open your training platform dashboard')
    console.log('  3. Go to Record → set task to "temperature reading"')
    console.log('  4. Record 30-50 episodes of picking up and placing the thermometer')
    console.log('  5. Save the dataset to ./datasets/')
    console.log('')
    console.log('Tips for good demonstrations:')
    console.log('  - Keep thermometer and target in consistent positions')
    console.log('  - Use smooth, deliberate motions')
    console.log('  - Include the full sequence: grasp → place → hold → return')
    console.log('  - Aim for 30-45 seconds per episode')
    process.exit(1)
  }

  if (episodes < MIN_EPISODES) {
    console.log(`\nWarning: ${episodes} episodes is below recommended minimum of ${MIN_EPISODES}`)
    console.log('Training may produce unreliable results. Consider recording more demos.\n')
  }

  // Ensure output directory exists
  fs.mkdirSync(config.outputDir, { recursive: true })

  // Start training
  console.log('Starting training...\n')

  try {
    const trainProcess = spawn('python3', [
      '-m', 'lerobot.scripts.train',
      `--dataset.local_dir=${config.datasetPath}`,
      `--policy.type=${config.policyType}`,
      `--output_dir=${config.outputDir}`,
      `--policy.device=${config.device}`,
      `--steps=${config.steps}`,
    ], {
      stdio: 'inherit',
      env: { ...process.env },
    })

    trainProcess.on('exit', (code) => {
      if (code === 0) {
        console.log('\n=== Training complete ===')
        console.log(`Checkpoint saved to: ${config.outputDir}`)
        console.log('')
        console.log('Next steps:')
        console.log('  1. Test the policy: npx tsx src/temperature-agent.ts --patient @handle --dry-run')
        console.log('  2. Run for real:    npx tsx src/temperature-agent.ts --patient @handle')
      } else {
        console.error(`\nTraining exited with code ${code}`)
      }
    })
  } catch (error) {
    console.error('Failed to start training:', error)
    console.log('')
    console.log('Make sure your training framework is installed.')
    console.log('If using the web dashboard, start training from the UI instead.')
    process.exit(1)
  }
}

main().catch(console.error)
