// Camera-only capture. No file picker fallback: capture= still permits a gallery.
export class CameraError extends Error {
  constructor(message) { super(message); this.name = 'CameraError'; }
}

export class Camera {
  constructor(video, { mediaDevices = globalThis.navigator?.mediaDevices } = {}) {
    this.video = video; this.mediaDevices = mediaDevices; this.stream = null; this.generation = 0;
  }
  async start() {
    this.stop();
    const generation = this.generation;
    if (!this.mediaDevices?.getUserMedia) throw new CameraError('The camera requires HTTPS or localhost and a compatible browser.');
    let stream;
    try {
      stream = await this.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    } catch (error) {
      if (generation !== this.generation) return false;
      const messages = {
        NotAllowedError: 'Allow camera access in your browser to photograph a flower.',
        NotFoundError: 'No camera was found on this device.',
        NotReadableError: 'Could not open the camera. Check whether another application is using it.',
        SecurityError: 'Your browser blocked the camera. Open the application using HTTPS or localhost.',
      };
      throw new CameraError(messages[error.name] || 'Could not open the camera. Please try again.');
    }
    if (generation !== this.generation) { stream.getTracks().forEach(track => track.stop()); return false; }
    this.stream = stream;
    this.video.srcObject = stream;
    try {
      await this.video.play();
      if (generation !== this.generation) return false;
      return true;
    } catch (error) {
      if (generation !== this.generation) return false;
      this.stop();
      throw new CameraError('Could not start the camera preview. Please try again.');
    }
  }
  async capture() {
    if (!this.stream || !this.video.videoWidth || !this.video.videoHeight || this.video.readyState < 2) throw new CameraError('Wait until the camera is ready.');
    const canvas = document.createElement('canvas');
    // Preserve the complete camera frame at its native video resolution.
    canvas.width = this.video.videoWidth; canvas.height = this.video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new CameraError('This browser cannot capture a photograph.');
    context.drawImage(this.video, 0, 0);
    const photo = await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new CameraError('Could not capture the photograph.')), 'image/png'));
    return { photo, canvas, capturedAt: new Date().toISOString() };
  }
  stop() {
    this.generation++;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null; this.video.srcObject = null;
  }
}
