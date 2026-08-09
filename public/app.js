import {
  PoseLandmarker,
  FilesetResolver,
  DrawingUtils
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const preview = document.getElementById("preview");
const measurementsEl = document.getElementById("measurements");
const heightInput = document.getElementById("heightInput");
const sexSelect = document.getElementById("sexSelect");

let poseLandmarker = null;
let runningMode = "IMAGE";
let cameraStream = null;
let animationId = null;
let lastVideoTime = -1;

// Simple average ratios (very rough, for prototype only)
const RATIOS = {
  male: {
    shoulderToHeight: 0.25,
    chestToHeight: 0.52,   // circumference factor approximation
    waistToHeight: 0.45,
    hipToHeight: 0.53
  },
  female: {
    shoulderToHeight: 0.23,
    chestToHeight: 0.50,
    waistToHeight: 0.42,
    hipToHeight: 0.56
  }
};

async function createPoseLandmarker() {
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );

  poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
      delegate: "GPU"
    },
    runningMode: runningMode,
    numPoses: 1
  });
}

function setCanvasSize(w, h) {
  canvas.width = w;
  canvas.height = h;
}

function drawLandmarks(landmarks, width, height) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!landmarks || landmarks.length === 0) return;

  const drawingUtils = new DrawingUtils(ctx);
  for (const landmark of landmarks) {
    drawingUtils.drawLandmarks(landmark, {
      radius: (data) => DrawingUtils.lerp(data.from?.z ?? 0, -0.15, 0.1, 5, 1)
    });
    drawingUtils.drawConnectors(landmark, PoseLandmarker.POSE_CONNECTIONS);
  }
}

function estimateMeasurements(landmarks) {
  if (!landmarks || landmarks.length < 33) {
    measurementsEl.innerHTML = "<li>No pose detected</li>";
    return;
  }

  const heightCm = parseFloat(heightInput.value) || 175;
  const sex = sexSelect.value;
  const r = RATIOS[sex];

  // MediaPipe world landmarks are in meters roughly relative to hip center
  // We use a simple 2D approach scaled by user height for the prototype.

  const lm = landmarks[0]; // first (and only) pose

  // Key points (normalized image coords)
  const leftShoulder = lm[11];
  const rightShoulder = lm[12];
  const leftHip = lm[23];
  const rightHip = lm[24];
  const leftAnkle = lm[27];
  const rightAnkle = lm[28];
  const nose = lm[0];

  // Approximate pixel height of the person in the frame
  const topY = Math.min(nose.y, leftShoulder.y, rightShoulder.y);
  const bottomY = Math.max(leftAnkle.y, rightAnkle.y);
  const personHeightNorm = Math.abs(bottomY - topY);

  if (personHeightNorm < 0.1) {
    measurementsEl.innerHTML = "<li>Person too small / incomplete in frame</li>";
    return;
  }

  // Scale factor: how many cm per normalized unit
  const cmPerUnit = heightCm / personHeightNorm;

  // Shoulder width (approx)
  const shoulderWidthNorm = Math.hypot(
    leftShoulder.x - rightShoulder.x,
    leftShoulder.y - rightShoulder.y
  );
  const shoulderWidthCm = shoulderWidthNorm * cmPerUnit;

  // Hip width
  const hipWidthNorm = Math.hypot(
    leftHip.x - rightHip.x,
    leftHip.y - rightHip.y
  );
  const hipWidthCm = hipWidthNorm * cmPerUnit;

  // Very crude circumference estimates using ellipse approximation
  // and average depth factors
  const shoulderCirc = shoulderWidthCm * 2.4; // rough
  const chestCirc = heightCm * r.chestToHeight;
  const waistCirc = heightCm * r.waistToHeight;
  const hipCirc = Math.max(hipWidthCm * 2.6, heightCm * r.hipToHeight);

  const items = [
    ["Height (input)", `${heightCm.toFixed(1)} cm`],
    ["Shoulder width (est)", `${shoulderWidthCm.toFixed(1)} cm`],
    ["Chest circ (rough)", `${chestCirc.toFixed(1)} cm`],
    ["Waist circ (rough)", `${waistCirc.toFixed(1)} cm`],
    ["Hip circ (rough)", `${hipCirc.toFixed(1)} cm`]
  ];

  measurementsEl.innerHTML = items
    .map(([k, v]) => `<li><span>${k}</span><strong>${v}</strong></li>`)
    .join("");
}

async function detectImage(imageElement) {
  if (!poseLandmarker) await createPoseLandmarker();

  if (runningMode !== "IMAGE") {
    runningMode = "IMAGE";
    await poseLandmarker.setOptions({ runningMode: "IMAGE" });
  }

  const result = poseLandmarker.detect(imageElement);
  setCanvasSize(imageElement.naturalWidth || imageElement.videoWidth, imageElement.naturalHeight || imageElement.videoHeight);
  drawLandmarks(result.landmarks, canvas.width, canvas.height);
  estimateMeasurements(result.landmarks);
}

async function predictWebcam() {
  if (!poseLandmarker) await createPoseLandmarker();

  if (runningMode !== "VIDEO") {
    runningMode = "VIDEO";
    await poseLandmarker.setOptions({ runningMode: "VIDEO" });
  }

  const now = performance.now();
  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const result = poseLandmarker.detectForVideo(video, now);
    setCanvasSize(video.videoWidth, video.videoHeight);
    drawLandmarks(result.landmarks, canvas.width, canvas.height);
    estimateMeasurements(result.landmarks);
  }

  animationId = requestAnimationFrame(predictWebcam);
}

async function startCamera() {
  stopCamera();
  preview.hidden = true;
  video.hidden = false;

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 1280 } },
      audio: false
    });
    video.srcObject = cameraStream;
    await video.play();
    document.getElementById("stopBtn").disabled = false;
    predictWebcam();
  } catch (err) {
    alert("Could not access camera: " + err.message);
  }
}

function stopCamera() {
  if (animationId) cancelAnimationFrame(animationId);
  animationId = null;
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  video.srcObject = null;
  document.getElementById("stopBtn").disabled = true;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

document.getElementById("cameraBtn").addEventListener("click", startCamera);
document.getElementById("stopBtn").addEventListener("click", stopCamera);

document.getElementById("fileInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  stopCamera();
  video.hidden = true;
  preview.hidden = false;

  const url = URL.createObjectURL(file);
  preview.onload = async () => {
    await detectImage(preview);
    URL.revokeObjectURL(url);
  };
  preview.src = url;
});

// Initialize model early
createPoseLandmarker().catch(console.error);
