# DigitalGarden

A tiny flower-discovery game. Explore outside, photograph flowers, and grow a collection of unlocked botanical badges.

> **Original concept:** [mbarbosa1/DigitalGarden](https://github.com/mbarbosa1/DigitalGarden) — the idea was described as a virtual garden in Unity by its creator and their friend Sofi. This repository is an **independent MVP experiment in a fork**, not a contribution merged upstream.

## MVP

- **14 recognizable flowers** start as muted circular badges, including common and scientific names.
- **Choose or drop a photo**, then receive up to three possible flower matches.
- **Confirm** the matching flower to unlock its badge and update the collection progress.
- **No account, no database, no API key, no server**. Discoveries are stored in your browser's \`localStorage\`.
- **Photos are not uploaded to our server**. Inference runs in-browser with [Transformers.js](https://huggingface.co/docs/transformers.js) and the [Xenova/clip-vit-base-patch32](https://huggingface.co/Xenova/clip-vit-base-patch32) model. The browser downloads the model files from external services on first use.

## Run

Open \`index.html\` via a local HTTP server (modules may be restricted on \`file://\`):

\`\`\`bash
python -m http.server 8000
\`\`\`

Open \`http://localhost:8000\`. No build process or dependency installation needed.

## Publish on GitHub Pages

This fork can be deployed by going to **Settings → Pages → Build and deployment → Deploy from a branch**, selecting **main** and **/(root)**, and saving.

Expected URL after deployment: https://aesgalexis.github.io/DigitalGarden/

## Known limitations

- **Experimental identification, not reliable botanical species verification**: CLIP ranks a limited set of prompts and can be wrong, especially for similar flowers or cluttered pictures. The user must confirm before a badge unlocks.
- The initial model download is large (the quantized ONNX model alone is ~189 MB). It needs internet and a reasonably capable browser.
- Collection progress is **per browser**, not synced between devices. Clearing browser storage removes it.
- Several flower icons use approximate emoji; photography-based artwork, real-world model validation and smaller models are possible next steps.
- Some listed botanical names represent common cultivated forms or species groups, and image recognition is not sufficient to establish strict species-level identification.

## Scope

The product is deliberately small: **see flowers → photograph → identify candidate → confirm → unlock**. No login, points economy, virtual watering, or backend.

Made to explore the idea and potentially collaborate with the original creator.