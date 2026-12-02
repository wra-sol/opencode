import {
  OptimizedBuffer,
  RGBA,
  TextareaRenderable,
  type RenderContext,
  type TextareaOptions,
} from "@opentui/core"
import { extend } from "@opentui/solid"

const ASTERISK = "*".codePointAt(0)!
const SPACE = " ".codePointAt(0)!
const CONTINUATION = 0xc0000000 | 0
const TRANSPARENT = RGBA.fromValues(0, 0, 0, 0)

type SecretTextareaOptions = TextareaOptions & {
  secret?: boolean
}

/**
 * Textarea that masks its drawn content with `*` while the real text stays in the
 * edit buffer, so cursor movement, backspace, selection and undo keep operating on
 * the actual secret and `plainText` still resolves it for the caller.
 *
 * The editor draws into an owned scratch buffer and the masked result is composed
 * onto the target. Paint hooks may not read the target frame, and masking after
 * `super.renderSelf` would have to do exactly that.
 */
class SecretTextareaRenderable extends TextareaRenderable {
  private _secret = false
  private scratch: OptimizedBuffer | undefined

  constructor(ctx: RenderContext, options: SecretTextareaOptions) {
    super(ctx, options)
    this.secret = options.secret
  }

  set secret(value: boolean | undefined) {
    const enabled = value === true
    if (enabled === this._secret) return
    this._secret = enabled
    this.requestRender()
  }

  override getSelectedText(): string {
    // Copy-on-select and Ctrl+C resolve the selection through this method, so a
    // masked field must never hand out its value there.
    if (this._secret) return ""
    return super.getSelectedText()
  }

  protected override renderSelf(buffer: OptimizedBuffer) {
    // An empty field only draws its placeholder, which is a hint rather than a secret.
    if (!this._secret || this.plainText === "") {
      super.renderSelf(buffer)
      return
    }
    if (!this.scratch)
      this.scratch = OptimizedBuffer.create(this.width, this.height, this._ctx.widthMethod, {
        owner: this._ctx.nativeScene,
        respectAlpha: true,
      })
    if (this.scratch.width !== this.width || this.scratch.height !== this.height)
      this.scratch.resize(this.width, this.height)

    this.scratch.clear(TRANSPARENT)
    this.scratch.drawEditorView(this.editorView, 0, 0)
    this.scratch.withBuffers((cells) => {
      const characters = cells.char
      for (let row = 0; row < this.height; row++) {
        const line = row * this.width
        let last = -1
        for (let column = 0; column < this.width; column++) {
          const cell = characters[line + column]
          if (cell !== SPACE && cell !== 0) last = column
        }
        // Mask only the drawn span so trailing padding keeps the field background.
        for (let column = 0; column <= last; column++) {
          const cell = line + column
          // Blank the continuation cell behind a masked wide glyph so its width,
          // and with it the cursor column, is preserved.
          characters[cell] = (characters[cell] & CONTINUATION) === CONTINUATION ? SPACE : ASTERISK
        }
      }
    })
    buffer.drawFrameBuffer(Math.trunc(this._screenX), Math.trunc(this._screenY), this.scratch)
  }

  protected override destroyOwnedResources() {
    this.scratch?.destroy()
    this.scratch = undefined
    super.destroyOwnedResources()
  }
}

extend({ secret_textarea: SecretTextareaRenderable })

declare module "@opentui/solid" {
  interface OpenTUIComponents {
    secret_textarea: typeof SecretTextareaRenderable
  }
}
