declare module '../pkg/stego_wasm' {
  const init: (module_or_path?: any) => Promise<void>
  export function hide_message(pixels: number[], message: string, password: string): number[]
  export function reveal_message(pixels: Uint8Array, password: string): string
  export default init
}

declare module '*.wasm' {
  const content: any
  export default content
}
