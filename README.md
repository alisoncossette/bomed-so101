# BoMed SO-101 — Temperature Reading Robot

An SO-101 robotic arm that takes patient temperature readings and records them to the [BoMed Patient Portal](https://github.com/YOUR_USERNAME/bomed-world) via Bolospot relay.

## What it does

1. **Trained policy** executes the temperature-taking motion (grasp thermometer → place on patient → hold)
2. **Arm-mounted camera + OCR** reads the thermometer display value
3. **Bolospot relay** sends the reading to the patient's BoMed portal in real time
4. Patient sees it in their Vitals card — with permission controls intact

## Hardware

| Component | Details |
|---|---|
| SO-101 leader + follower arms | 6-DOF, Feetech STS-3215 servos |
| Arm-mounted camera | USB, pointed at gripper/thermometer |
| Digital thermometer | Pen-style with large display (ideally with USB data out) |
| Compute | Linux/Mac with GPU for training, any machine for inference |

## Setup

```bash
git clone https://github.com/YOUR_USERNAME/bomed-so101.git
cd bomed-so101
npm install

cp .env.example .env
# Edit .env with your Bolospot API key and hardware config
```

## Training the Robot

### 1. Record demonstrations (30-50 episodes)

Open your training platform dashboard and record episodes of the full temperature sequence:
- **Grasp** the thermometer from its cradle
- **Place** it on the target (forehead/surface)
- **Hold** for 3-5 seconds while reading stabilizes
- **Return** the thermometer to the cradle

Tips:
- Keep thermometer and target in consistent positions
- Use smooth, deliberate motions
- Use both the arm-mounted camera and an external front camera
- Aim for 30-45 seconds per episode

### 2. Train the policy

```bash
npm run train

# Or with custom options:
npx tsx scripts/train-pipeline.ts --steps 300000 --policy act
```

### 3. Calibrate OCR

```bash
npm run calibrate
```

Point the arm camera at the thermometer display and verify readings are accurate.

## Running

```bash
# Single reading
npm run read -- --patient @jane.doe

# Continuous monitoring
npm run read:continuous -- --patient @jane.doe

# Dry run (no relay, just robot + OCR)
npm run read -- --patient @jane.doe --dry-run
```

## How it connects to BoMed

This robot acts as a **Ladybug.bot device** — it sends vitals through the same Bolospot relay that the simulated `ladybug-bot.ts` agent uses in `bomed-world`. The patient must grant `vitals:write` permission for the readings to be accepted.

```
SO-101 Robot → Bolospot Relay (vitals:write) → BoMed Portal → Patient's Vitals Card
```

## Project Structure

```
src/
├── temperature-agent.ts   # Main agent — orchestrates the full flow
├── robot.ts               # SO-101 hardware controller + policy executor
└── ocr.ts                 # Camera capture + Tesseract OCR for display reading
scripts/
├── train-pipeline.ts      # Training automation helper
└── calibrate-ocr.ts       # OCR calibration/testing tool
config/                    # Robot and training config files
checkpoints/               # Trained policy checkpoints (git-ignored)
datasets/                  # Recorded demonstration episodes (git-ignored)
```

## Hackathon

PL_Genesis: Frontiers of Collaboration — AI & Robotics Track
