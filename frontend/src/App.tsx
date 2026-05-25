import { useEffect, useRef, useState } from 'react'
import init, { hide_message, reveal_message } from '../pkg/stego_wasm'

type Status = { type: 'info' | 'success' | 'error'; text: string } | null

function App() {
  const [wasmReady, setWasmReady] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [originalUrl, setOriginalUrl] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [resultUrl, setResultUrl] = useState<string | null>(null)
  const [revealed, setRevealed] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const [loading, setLoading] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    init()
      .then(() => setWasmReady(true))
      .catch((err) =>
        setStatus({ type: 'error', text: `WASM 初始化失败: ${err}` })
      )
  }, [])

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setOriginalUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  useEffect(() => {
    return () => {
      if (resultUrl) URL.revokeObjectURL(resultUrl)
    }
  }, [resultUrl])

  const readImageData = (
    img: HTMLImageElement
  ): Promise<{ data: Uint8ClampedArray; width: number; height: number }> => {
    return new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('无法获取 canvas context'))
      ctx.drawImage(img, 0, 0)
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      resolve({ data: imgData.data, width: canvas.width, height: canvas.height })
    })
  }

  const loadImage = (url: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = url
    })
  }

  const pixelsToCanvasUrl = (
    pixels: Uint8Array,
    width: number,
    height: number,
    mimeType: string
  ): Promise<string> => {
    return new Promise((resolve, reject) => {
      const canvas = canvasRef.current ?? document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('无法获取 canvas context'))
      const imageData = ctx.createImageData(width, height)
      imageData.data.set(new Uint8ClampedArray(pixels))
      ctx.putImageData(imageData, 0, 0)
      canvas.toBlob(
        (blob) => {
          if (!blob) return reject(new Error('无法生成 Blob'))
          resolve(URL.createObjectURL(blob))
        },
        mimeType,
        1.0
      )
    })
  }

  const handleEncode = async () => {
    if (!file || !message.trim()) {
      setStatus({ type: 'error', text: '请上传图片并输入秘密文本' })
      return
    }
    if (!wasmReady) {
      setStatus({ type: 'error', text: 'WASM 模块尚未加载完成' })
      return
    }
    setLoading(true)
    setStatus({ type: 'info', text: '正在处理图像...' })
    setRevealed(null)
    try {
      const url = URL.createObjectURL(file)
      const img = await loadImage(url)
      URL.revokeObjectURL(url)
      const { data, width, height } = await readImageData(img)
      const result = hide_message(Array.from(data), message, password)
      const outUrl = await pixelsToCanvasUrl(
        new Uint8Array(result),
        width,
        height,
        file.type === 'image/png' ? 'image/png' : 'image/png'
      )
      if (resultUrl) URL.revokeObjectURL(resultUrl)
      setResultUrl(outUrl)
      setStatus({
        type: 'success',
        text: `隐藏成功！处理后图像尺寸: ${width}×${height}`,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setStatus({ type: 'error', text: `处理失败: ${msg}` })
    } finally {
      setLoading(false)
    }
  }

  const handleDecode = async () => {
    if (!file) {
      setStatus({ type: 'error', text: '请先上传图片' })
      return
    }
    if (!wasmReady) {
      setStatus({ type: 'error', text: 'WASM 模块尚未加载完成' })
      return
    }
    setLoading(true)
    setStatus({ type: 'info', text: '正在提取隐藏文本...' })
    setRevealed(null)
    try {
      const url = URL.createObjectURL(file)
      const img = await loadImage(url)
      URL.revokeObjectURL(url)
      const { data } = await readImageData(img)
      const text = reveal_message(new Uint8Array(data), password)
      setRevealed(text)
      setStatus({ type: 'success', text: '提取成功' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setStatus({ type: 'error', text: `提取失败: ${msg}` })
    } finally {
      setLoading(false)
    }
  }

  const handleDownload = () => {
    if (!resultUrl) return
    const a = document.createElement('a')
    a.href = resultUrl
    a.download = 'stego-output.png'
    a.click()
  }

  const handleReset = () => {
    setFile(null)
    setOriginalUrl(null)
    setMessage('')
    setPassword('')
    if (resultUrl) URL.revokeObjectURL(resultUrl)
    setResultUrl(null)
    setRevealed(null)
    setStatus(null)
  }

  return (
    <div className="app">
      <h1 className="title">LSB 图像隐写</h1>
      <p className="subtitle">
        基于 Rust + WebAssembly 的最低有效位隐写工具，支持 AES-256 加密。秘密文本经加密后写入像素 R/G/B 通道的最低位，人眼不可察觉。
      </p>

      <div className="card">
        <h2>1. 上传图像</h2>
        <div className="row">
          <label>选择一张 PNG 图片（推荐无损格式以保留 LSB 信息）</label>
          <input
            type="file"
            accept="image/png,image/bmp"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
      </div>

      <div className="card">
        <h2>2. 输入秘密文本</h2>
        <div className="row">
          <label>要隐藏在图像中的文本内容</label>
          <textarea
            placeholder="在此输入秘密文本..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
        <div className="row">
          <label>密码（可选，留空则不加密；设置后解码必须输入相同密码）</label>
          <input
            type="password"
            placeholder="输入密码..."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{
              width: '100%',
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid #334155',
              background: '#0f172a',
              color: '#e2e8f0',
              fontFamily: 'inherit',
              fontSize: 14,
            }}
          />
        </div>
        <div className="actions">
          <button
            className="btn btn-primary"
            onClick={handleEncode}
            disabled={loading || !wasmReady || !file || !message.trim()}
          >
            {loading ? '处理中...' : '隐藏并生成图像'}
          </button>
          <button
            className="btn btn-secondary"
            onClick={handleDecode}
            disabled={loading || !wasmReady || !file}
          >
            从上传图提取文本
          </button>
          <button className="btn btn-secondary" onClick={handleReset}>
            重置
          </button>
        </div>
        {status && (
          <div className={`status status-${status.type}`}>{status.text}</div>
        )}
      </div>

      <div className="card">
        <h2>3. 预览与下载</h2>
        <div className="preview-area">
          <div className="preview-box">
            {originalUrl ? (
              <>
                <img src={originalUrl} alt="原图" />
                <div className="preview-label">原图</div>
              </>
            ) : (
              <div className="empty">请上传图片</div>
            )}
          </div>
          <div className="preview-box">
            {resultUrl ? (
              <>
                <img src={resultUrl} alt="处理后" />
                <div className="preview-label">处理后（含隐藏文本）</div>
              </>
            ) : (
              <div className="empty">等待生成...</div>
            )}
          </div>
        </div>
        {resultUrl && (
          <div className="actions" style={{ marginTop: 16 }}>
            <button className="btn btn-primary" onClick={handleDownload}>
              下载 PNG
            </button>
          </div>
        )}
      </div>

      {revealed !== null && (
        <div className="card">
          <h2>提取到的文本</h2>
          <div className="reveal-output">{revealed || '（空）'}</div>
        </div>
      )}

      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  )
}

export default App
