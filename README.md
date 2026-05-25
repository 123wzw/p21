# p21 — Rust/WASM + React + Go 的 LSB 图像隐写

## 目录结构

```
p21/
├── stego-wasm/     Rust 库，被编译为 WebAssembly
├── frontend/       React + Vite 前端
└── server/         Go 极简静态文件服务器
```

## 构建步骤

### 1. 构建 WebAssembly

前置：安装 [Rust](https://www.rust-lang.org/) 与 [wasm-pack](https://rustwasm.github.io/wasm-pack/installer/)。

```bash
cd stego-wasm
wasm-pack build --target web --out-dir ../frontend/pkg
```

产物将生成到 `frontend/pkg/`，前端直接通过 `import init, { hide_message, reveal_message } from '../pkg/stego_wasm'` 使用。

### 2. 构建前端

```bash
cd frontend
npm install
npm run build
```

产物在 `frontend/dist/`。

开发模式：

```bash
npm run dev
```

### 3. 运行 Go 静态服务器

```bash
cd server
go run . -dir ../frontend/dist -addr :8080
```

然后访问 `http://localhost:8080/`。

也可以编译成可执行文件：

```bash
go build -o stego-server .
./stego-server -dir ../frontend/dist -addr :8080
```

## 使用

1. 上传一张 PNG 图片（推荐无损格式，以保留 LSB 位）。
2. 输入要隐藏的秘密文本。
3. 点击「隐藏并生成图像」，Rust/WASM 将文本逐 bit 写入每个像素的最低有效位。
4. 下载处理后的 PNG 图片。
5. 如需验证：上传处理后的图片，点击「从上传图提取文本」，即可还原原文。

## 隐写格式

- 前 4 字节 = 消息字节长度（大端序）
- 接下来 N 字节 = UTF-8 编码的消息
- 每 1 字节消耗 8 个像素字节的 LSB

## 注意

- 消息越大，所需像素越多：字节数 ≤ 像素总数 × 4 / 8。
- JPEG 为有损压缩，会破坏 LSB，请使用 PNG 或 BMP。
