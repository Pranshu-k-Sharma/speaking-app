class LivePcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.samplesPerChunk = 320
    this.pcmBuffer = new ArrayBuffer(this.samplesPerChunk * 2)
    this.pcmView = new DataView(this.pcmBuffer)
    this.sampleIndex = 0
    this.squareSum = 0
  }

  process(inputs, outputs) {
    const input = inputs[0]?.[0]
    const output = outputs[0]?.[0]
    if (output) output.fill(0)
    if (!input) return true

    for (const sample of input) {
      const clipped = Math.max(-1, Math.min(1, sample))
      const pcmSample = clipped < 0
        ? Math.round(clipped * 0x8000)
        : Math.round(clipped * 0x7fff)
      this.pcmView.setInt16(this.sampleIndex * 2, pcmSample, true)
      this.squareSum += clipped * clipped
      this.sampleIndex += 1

      if (this.sampleIndex === this.samplesPerChunk) {
        const pcmBuffer = this.pcmBuffer
        const rms = Math.sqrt(this.squareSum / this.samplesPerChunk)
        this.port.postMessage({ pcmBuffer, rms }, [pcmBuffer])
        this.pcmBuffer = new ArrayBuffer(this.samplesPerChunk * 2)
        this.pcmView = new DataView(this.pcmBuffer)
        this.sampleIndex = 0
        this.squareSum = 0
      }
    }

    return true
  }
}

registerProcessor('live-pcm-capture', LivePcmCaptureProcessor)
