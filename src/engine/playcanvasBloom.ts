import * as pc from 'playcanvas';

/**
 * Custom WebGL2 PlayCanvas HDR Bloom & Cinematic Vignette PostEffect.
 * Extracts high-luminance emissive and specular highlights and composites a silky multi-tap halo.
 */
export class AtelierBloomPostEffect extends pc.PostEffect {
  private shader: pc.Shader;
  public bloomIntensity = 0.15;
  public bloomThreshold = 0.94;
  public vignetteStrength = 0.16;

  constructor(graphicsDevice: pc.GraphicsDevice) {
    super(graphicsDevice);

    const fshader = /* glsl */ `
      uniform sampler2D uColorBuffer;
      uniform vec2 uTexelSize;
      uniform float uBloomIntensity;
      uniform float uBloomThreshold;
      uniform float uVignette;
      varying vec2 vUv0;

      vec3 brightPass(vec3 col) {
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float soft = smoothstep(uBloomThreshold, uBloomThreshold + 0.35, lum);
        return col * soft;
      }

      void main() {
        vec4 base = texture2D(uColorBuffer, vUv0);
        vec3 bloom = vec3(0.0);

        // 12-tap dual-radius radial Gaussian glow sampling
        vec2 t1 = uTexelSize * 2.4;
        vec2 t2 = uTexelSize * 5.2;

        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2( t1.x,  0.0)).rgb) * 0.14;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2(-t1.x,  0.0)).rgb) * 0.14;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2( 0.0,  t1.y)).rgb) * 0.14;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2( 0.0, -t1.y)).rgb) * 0.14;

        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2( t1.x,  t1.y)).rgb) * 0.10;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2(-t1.x,  t1.y)).rgb) * 0.10;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2( t1.x, -t1.y)).rgb) * 0.10;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2(-t1.x, -t1.y)).rgb) * 0.10;

        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2( t2.x,  t2.y)).rgb) * 0.06;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2(-t2.x,  t2.y)).rgb) * 0.06;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2( t2.x, -t2.y)).rgb) * 0.06;
        bloom += brightPass(texture2D(uColorBuffer, vUv0 + vec2(-t2.x, -t2.y)).rgb) * 0.06;

        vec3 color = base.rgb + bloom * uBloomIntensity;

        // Subtle optical lens vignette for Obsidian Atelier depth
        vec2 centered = vUv0 * 2.0 - 1.0;
        float vig = 1.0 - dot(centered, centered) * uVignette;
        color *= clamp(vig, 0.65, 1.0);

        gl_FragColor = vec4(color, base.a);
      }
    `;

    this.shader = pc.ShaderUtils.createShader(graphicsDevice, {
      uniqueName: 'AtelierBloomPostEffectShader',
      attributes: {
        aPosition: pc.SEMANTIC_POSITION,
      },
      vertexGLSL: /* glsl */ `
        attribute vec2 aPosition;
        varying vec2 vUv0;
        void main(void) {
          gl_Position = vec4(aPosition, 0.0, 1.0);
          vUv0 = (aPosition.xy + 1.0) * 0.5;
        }
      `,
      fragmentGLSL: fshader,
    });
  }

  public render(
    inputTarget: pc.RenderTarget,
    outputTarget: pc.RenderTarget | null,
    rect?: pc.Vec4
  ): void {
    const scope = this.device.scope;
    const w = Math.max(1, inputTarget.width);
    const h = Math.max(1, inputTarget.height);
    scope.resolve('uColorBuffer').setValue(inputTarget.colorBuffer);
    scope.resolve('uTexelSize').setValue([1.0 / w, 1.0 / h]);
    scope.resolve('uBloomIntensity').setValue(this.bloomIntensity);
    scope.resolve('uBloomThreshold').setValue(this.bloomThreshold);
    scope.resolve('uVignette').setValue(this.vignetteStrength);
    this.drawQuad(outputTarget, this.shader, rect);
  }
}
