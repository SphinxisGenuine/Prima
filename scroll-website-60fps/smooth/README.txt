SMOOTH SCROLL WEBSITE
=====================
Everything is already converted (298 frames @ 60fps). To just preview:
    npx serve .        then open the address it prints

To re-convert (different video / settings):
    npm install
    node convert.js                              (input/ggg.mp4 -> 60 fps)
    node convert.js my.mp4 --fps=60 --width=1920 --quality=70
    node convert.js --fast                       (quicker, lower quality)
    node convert.js --no-logo-removal            (keep original corner)

Files: index.html (edit text here), convert.js, frames/, frames.json, mask.png (watermark area, 1280x720 only)
