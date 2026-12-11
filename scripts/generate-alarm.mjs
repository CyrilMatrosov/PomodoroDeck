import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const soundsDir = resolve(__dirname, "../com.pomodorodesk.sdPlugin/sounds");

const sampleRate = 44100;

function createSampleBuffer(durationSeconds) {
  return new Float32Array(Math.floor(sampleRate * durationSeconds));
}

/**
 * Adds a warm bell chime tone with gentle overtones and exponential decay.
 */
function addBellNote(samples, startSec, freqHz, lengthSec, amplitude, decayScale = 1) {
  const startSample = Math.floor(startSec * sampleRate);
  const noteSamples = Math.floor(lengthSec * sampleRate);

  const harmonics = [
    { mult: 1.0, weight: 1.0, decay: 3.4 * decayScale },
    { mult: 2.0, weight: 0.38, decay: 5.2 * decayScale },
    { mult: 3.0, weight: 0.14, decay: 7.5 * decayScale },
    { mult: 4.02, weight: 0.06, decay: 10.0 * decayScale }
  ];

  for (let i = 0; i < noteSamples; i++) {
    const idx = startSample + i;
    if (idx >= samples.length) {
      break;
    }

    const t = i / sampleRate;
    const attack = Math.min(1, t / 0.008);
    let value = 0;
    for (const h of harmonics) {
      value +=
        h.weight *
        Math.exp(-h.decay * t) *
        Math.sin(2 * Math.PI * freqHz * h.mult * t);
    }

    samples[idx] += amplitude * attack * value;
  }
}

function writeWav(filePath, samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) {
      peak = abs;
    }
  }
  const gain = peak > 0 ? 0.85 / peak : 1;

  const dataByteLength = samples.length * 2;
  const wav = Buffer.alloc(44 + dataByteLength);

  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataByteLength, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16); // PCM chunk size
  wav.writeUInt16LE(1, 20); // PCM format
  wav.writeUInt16LE(1, 22); // Mono
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  wav.writeUInt16LE(2, 32); // Block align
  wav.writeUInt16LE(16, 34); // Bits per sample
  wav.write("data", 36);
  wav.writeUInt32LE(dataByteLength, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] * gain));
    wav.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, wav);
  console.log(`Generated alarm: ${filePath} (${wav.length} bytes)`);
}

// 1. Default Work-end alarm: warm resolving chime (C5 -> E5 -> G5, C5 -> E5 -> C6)
const workSamples = createSampleBuffer(2.8);
addBellNote(workSamples, 0.0, 523.25, 0.85, 0.42);
addBellNote(workSamples, 0.22, 659.25, 0.85, 0.42);
addBellNote(workSamples, 0.44, 783.99, 1.05, 0.46);
addBellNote(workSamples, 1.25, 523.25, 0.85, 0.42);
addBellNote(workSamples, 1.47, 659.25, 0.85, 0.42);
addBellNote(workSamples, 1.69, 1046.5, 1.1, 0.48);
writeWav(resolve(soundsDir, "default-alarm.wav"), workSamples);

// 2. Default Relax-end alarm: crisp upbeat chime (G5 -> A5 -> D6, G5 -> D6)
const relaxSamples = createSampleBuffer(2.4);
addBellNote(relaxSamples, 0.0, 783.99, 0.65, 0.4, 1.3);
addBellNote(relaxSamples, 0.18, 880.0, 0.65, 0.42, 1.3);
addBellNote(relaxSamples, 0.36, 1174.66, 0.9, 0.46, 1.15);
addBellNote(relaxSamples, 1.15, 783.99, 0.65, 0.4, 1.3);
addBellNote(relaxSamples, 1.35, 1174.66, 1.0, 0.48, 1.1);
writeWav(resolve(soundsDir, "default-relax-alarm.wav"), relaxSamples);
