let worker;
let nextId = 0;
const jobs = new Map();

function disposeWorker() {
  worker?.terminate();
  worker = null;
  for (const job of jobs.values()) {
    clearTimeout(job.timer);
    job.reject(new Error('Photo recognition is unavailable.'));
  }
  jobs.clear();
}

function startWorker() {
  worker = new Worker(new URL('./recognition/worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const job = jobs.get(data.id);
    if (!job) return;
    jobs.delete(data.id);
    clearTimeout(job.timer);
    if (data.error) job.reject(new Error('Photo recognition is unavailable.'));
    else job.resolve(data.result);
  };
  worker.onerror = disposeWorker;
}

function canvasFor(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The photo could not be saved.')), 'image/jpeg', .88);
  });
}

function sizeOf(image) {
  return [image.videoWidth || image.naturalWidth || image.width, image.videoHeight || image.naturalHeight || image.height];
}

export async function readPhoto(blob) {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function preparePhoto(image) {
  const [width, height] = sizeOf(image);
  if (!width || !height) throw new Error('The photo has no image data.');
  const factor = Math.min(1, 1400 / Math.max(width, height));
  const canvas = canvasFor(Math.max(1, Math.round(width * factor)), Math.max(1, Math.round(height * factor)));
  const context = canvas.getContext('2d', { alpha: false });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return toJpeg(canvas);
}

export async function classifyPhoto(photo, category) {
  const image = await readPhoto(photo);
  const [width, height] = sizeOf(image);
  const side = Math.min(width, height);
  const canvas = canvasFor(224, 224);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, 224, 224);
  const { data } = context.getImageData(0, 0, 224, 224);
  const planeSize = 224 * 224;
  const pixels = new Float32Array(3 * planeSize);
  const mean = [.48145466, .4578275, .40821073];
  const std = [.26862954, .26130258, .27577711];
  for (let channel = 0; channel < 3; channel += 1) {
    for (let i = 0; i < planeSize; i += 1) {
      pixels[channel * planeSize + i] = (data[i * 4 + channel] / 255 - mean[channel]) / std[channel];
    }
  }
  if (!worker) startWorker();
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(disposeWorker, 35000);
    jobs.set(id, { resolve, reject, timer });
    worker.postMessage({ id, pixels, category }, [pixels.buffer]);
  });
}
