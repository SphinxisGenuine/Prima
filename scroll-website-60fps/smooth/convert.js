#!/usr/bin/env node
/**
 * convert.js  —  video  →  silky 60 fps frame sequence for the scroll website
 *
 * USAGE
 *   node convert.js                       (uses input/ggg.mp4, 60 fps, 1280 wide)
 *   node convert.js my.mp4                (different video)
 *   node convert.js my.mp4 --fps=60 --width=1920 --quality=70
 *   node convert.js --no-logo-removal     (skip the sparkle watermark fix)
 *   node convert.js --fast                (quicker, lower-quality interpolation)
 *
 * It finds ffmpeg automatically: first the npm package "ffmpeg-static"
 * (npm i ffmpeg-static), otherwise the ffmpeg already installed on your PC.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// ---------- options ----------
const args = process.argv.slice(2);
const opt = (name, def) => {
  const a = args.find(x => x.startsWith(`--${name}=`));
  return a ? a.split('=')[1] : def;
};
const input   = args.find(a => !a.startsWith('--')) || 'input/ggg.mp4';
const FPS     = parseInt(opt('fps', '60'), 10);
const WIDTH   = parseInt(opt('width', '1280'), 10);
const QUALITY = parseInt(opt('quality', '68'), 10);        // webp 0-100 (lower = smaller files)
const FAST    = args.includes('--fast');
const NO_LOGO = args.includes('--no-logo-removal');
const OUT     = path.join(__dirname, 'frames');
const MASK    = path.join(__dirname, 'mask.png');          // white = watermark area

// ---------- find ffmpeg ----------
function findFfmpeg() {
  try { const p = require('ffmpeg-static'); if (p && fs.existsSync(p)) return p; } catch (_) {}
  try { const p = require('@ffmpeg-installer/ffmpeg').path; if (p && fs.existsSync(p)) return p; } catch (_) {}
  const t = spawnSync('ffmpeg', ['-version']);
  if (t.status === 0) return 'ffmpeg';
  return null;
}
const ffmpeg = findFfmpeg();
if (!ffmpeg) {
  console.error('\n✖ ffmpeg not found. Run:  npm i ffmpeg-static   (or install ffmpeg on your system)\n');
  process.exit(1);
}
if (!fs.existsSync(input)) {
  console.error(`\n✖ Video not found: ${input}\n  Put your video in the "input" folder or pass its path: node convert.js path/to/video.mp4\n`);
  process.exit(1);
}

// does this ffmpeg support webp? (ffmpeg-static does; some builds don't)
const enc = spawnSync(ffmpeg, ['-hide_banner', '-encoders']).stdout.toString();
const useWebp = /libwebp/.test(enc);
const ext = useWebp ? 'webp' : 'jpg';

// ---------- clean output folder ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// ---------- build the filter chain ----------
const filters = [];
if (!NO_LOGO && fs.existsSync(MASK) && /1280x720/.test(probeSize())) {
  // removelogo needs the mask to be the same size as the video
  filters.push(`removelogo=${MASK.replace(/\\/g, '/').replace(':', '\\:')}`);
} else if (!NO_LOGO) {
  console.log('• Skipping watermark removal (mask is made for 1280x720 videos).');
}
// motion-compensated interpolation = invents smooth in-between frames
filters.push(
  FAST
    ? `minterpolate=fps=${FPS}:mi_mode=blend`
    : `minterpolate=fps=${FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`
);
filters.push(`scale=${WIDTH}:-2:flags=lanczos`);

function probeSize() {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-i', input]);
  const m = (r.stderr.toString().match(/, (\d{2,5}x\d{2,5})/) || [])[1];
  return m || '';
}

const ffArgs = [
  '-y', '-hide_banner', '-loglevel', 'error', '-stats',
  '-i', input, '-an',
  '-vf', filters.join(','),
  ...(useWebp
    ? ['-c:v', 'libwebp', '-quality', String(QUALITY), '-compression_level', '6']
    : ['-q:v', '3']),
  path.join(OUT, `f_%04d.${ext}`),
];

console.log(`\n▶ ffmpeg: ${ffmpeg}`);
console.log(`▶ ${input}  →  ${FPS} fps, ${WIDTH}px wide, .${ext}${FAST ? ' (fast mode)' : ''}`);
console.log('  Interpolating… this can take a few minutes. Please wait.\n');

const t0 = Date.now();
const r = spawnSync(ffmpeg, ffArgs, { stdio: 'inherit' });
if (r.status !== 0) { console.error('\n✖ ffmpeg failed.'); process.exit(1); }

// ---------- write frames.json so the website knows how many frames exist ----------
const count = fs.readdirSync(OUT).filter(f => f.endsWith('.' + ext)).length;
fs.writeFileSync(path.join(__dirname, 'frames.json'), JSON.stringify({ count, ext, pad: 4 }));
const mb = fs.readdirSync(OUT).reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0) / 1048576;
console.log(`\n✔ Done in ${Math.round((Date.now() - t0) / 1000)}s: ${count} frames, ${mb.toFixed(1)} MB`);
console.log('  Open index.html (via "npx serve") to preview.\n');
