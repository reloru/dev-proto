# dev-proto

**Browser-based pose estimation + rough body measurements**

This is a quick prototype that runs **entirely in the browser** using MediaPipe Pose Landmarker.

- Upload a photo or use the camera
- Enter your height
- Get approximate waist / hip / chest / shoulder estimates
- All processing happens client-side (no photo leaves the device unless you add a backend later)

It is packaged so you can deploy it as a **Cloudflare Worker** (serves the static frontend).

## Quick start (local)

```bash
npm install
npx wrangler dev
```

Then open the URL wrangler prints (usually http://localhost:8787).

## Deploy to Cloudflare Worker

```bash
npx wrangler deploy
```

## How the measurements work (very rough)

1. MediaPipe detects 33 body landmarks.
2. We scale the 3D skeleton so the model height matches the height you typed.
3. Simple geometric ratios + average human proportions are used to estimate:
   - Shoulder width
   - Chest circumference (very approximate)
   - Waist circumference
   - Hip circumference

These numbers are **not accurate**. They are only for rapid prototyping and demos.

## Next steps you can take

- Replace the simple ratios with a better regression or a small on-device model
- Add a Cloudflare Worker AI call for a vision-LLM estimate as a second opinion
- Add front + side photo mode
- Store history in KV / D1

---

Built as a fast prototype for body measurement experiments.
